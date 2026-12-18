import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  Money,
  NotFoundError,
  type BillerGatewayPort,
  type BillerOutcome,
  type StatusQueryOutcome,
} from '../../../shared';
import {
  BILLER_CONFIG,
  loadBillerConfig,
  type BillerConfig,
} from '../../../shared/config/biller.config';

const AQUACO_ERROR_REASONS: Record<string, string> = {
  E101: 'E101: Payment amount exceeds bill amount',
  E500: 'E500: Internal error at AquaCo',
};

function extractXmlTag(xml: string, tagName: string): string | null {
  const regex = new RegExp(
    `<(?:[\\w-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${tagName}>`,
    'i',
  );
  const match = regex.exec(xml);
  return match ? match[1].trim() : null;
}

@Injectable()
export class BillerGatewayService implements BillerGatewayPort {
  private readonly config: BillerConfig;

  constructor(
    @Optional() @Inject(BILLER_CONFIG) config?: BillerConfig,
  ) {
    this.config = config ?? loadBillerConfig();
  }

  static fromConfig(config: BillerConfig): BillerGatewayService {
    return new BillerGatewayService(config);
  }

  private async postWithTimeout(
    url: string,
    headers: Record<string, string>,
    body: string,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      return await fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async getWithTimeout(url: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      return await fetch(url, {
        method: 'GET',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private isAbortError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name?: unknown }).name === 'AbortError'
    );
  }

  async inquiry(input: {
    billerCode: string;
    fields: Record<string, string>;
  }): Promise<{ amountDue: Money }> {
    const code = input.billerCode.trim().toUpperCase();

    if (code === 'ELECTROCO') {
      const res = await this.postWithTimeout(
        `${this.config.baseUrl}/electroco/v1/inquiry`,
        { 'Content-Type': 'application/json' },
        JSON.stringify({ meterNumber: input.fields.meterNumber ?? '' }),
      );
      if (!res.ok) {
        throw new Error(`ElectroCo inquiry failed with status ${res.status}`);
      }
      const data = (await res.json()) as { amountDue: string };
      return { amountDue: Money.of(data.amountDue) };
    }

    if (code === 'AQUACO') {
      const accountNo = input.fields.AccountNo ?? input.fields.accountNo ?? '';
      const res = await this.postWithTimeout(
        `${this.config.baseUrl}/aquaco/soap`,
        { 'Content-Type': 'application/xml' },
        `<InquiryRequest><AccountNo>${accountNo}</AccountNo></InquiryRequest>`,
      );
      if (!res.ok) {
        throw new Error(`AquaCo inquiry failed with status ${res.status}`);
      }
      const xml = await res.text();
      const amountDue = extractXmlTag(xml, 'AmountDue');
      if (!amountDue) {
        throw new Error('AquaCo inquiry response missing AmountDue');
      }
      return { amountDue: Money.of(amountDue) };
    }

    if (code === 'TOPUPNET') {
      return { amountDue: Money.of('0.00') };
    }

    throw new NotFoundError(`Unknown biller: ${input.billerCode}`);
  }

  async pay(input: {
    billerCode: string;
    reference: string;
    fields: Record<string, string>;
    amount: Money;
  }): Promise<{
    outcome: BillerOutcome;
    billerReference?: string;
    reason?: string;
  }> {
    const code = input.billerCode.trim().toUpperCase();

    try {
      if (code === 'ELECTROCO') {
        const res = await this.postWithTimeout(
          `${this.config.baseUrl}/electroco/v1/pay`,
          { 'Content-Type': 'application/json' },
          JSON.stringify({
            reference: input.reference,
            meterNumber: input.fields.meterNumber ?? '',
            amount: input.amount.toString(),
          }),
        );
        if (!res.ok) {
          return {
            outcome: 'REFUSED',
            reason: `ElectroCo HTTP ${res.status}`,
          };
        }
        const data = (await res.json()) as {
          status: 'PAID' | 'REFUSED';
          receiptId?: string;
          reason?: string;
        };
        if (data.status === 'PAID') {
          return { outcome: 'CONFIRMED', billerReference: data.receiptId };
        }
        return {
          outcome: 'REFUSED',
          reason: data.reason ?? 'ElectroCo refused payment',
        };
      }

      if (code === 'AQUACO') {
        const accountNo =
          input.fields.AccountNo ?? input.fields.accountNo ?? '';
        const res = await this.postWithTimeout(
          `${this.config.baseUrl}/aquaco/soap`,
          { 'Content-Type': 'application/xml' },
          `<PayRequest><Ref>${input.reference}</Ref><AccountNo>${accountNo}</AccountNo><Amount>${input.amount.toString()}</Amount></PayRequest>`,
        );
        if (!res.ok) {
          return {
            outcome: 'REFUSED',
            reason: `AquaCo HTTP ${res.status}`,
          };
        }
        const xml = await res.text();
        const responseCode = extractXmlTag(xml, 'Code') ?? 'E500';
        if (responseCode === '00') {
          const receiptId = extractXmlTag(xml, 'ReceiptId') ?? undefined;
          return { outcome: 'CONFIRMED', billerReference: receiptId };
        }
        const message = extractXmlTag(xml, 'Message');
        const mapped =
          AQUACO_ERROR_REASONS[responseCode] ??
          `AquaCo error ${responseCode}`;
        return {
          outcome: 'REFUSED',
          reason: message ? `${responseCode}: ${message}` : mapped,
        };
      }

      if (code === 'TOPUPNET') {
        const res = await this.postWithTimeout(
          `${this.config.baseUrl}/topupnet/topup`,
          { 'Content-Type': 'application/json' },
          JSON.stringify({
            reference: input.reference,
            phoneNumber: input.fields.phoneNumber ?? '',
            amount: input.amount.toString(),
            callbackUrl: `${this.config.callbackBaseUrl}/callbacks/topupnet`,
          }),
        );
        if (res.status === 202 || res.ok) {
          return { outcome: 'ACCEPTED_ASYNC' };
        }
        return {
          outcome: 'REFUSED',
          reason: `TopUpNet HTTP ${res.status}`,
        };
      }
    } catch (error) {
      if (this.isAbortError(error)) {
        return {
          outcome: 'TIMEOUT',
          reason: `Biller ${input.billerCode} timed out after ${this.config.timeoutMs}ms`,
        };
      }
      throw error;
    }

    throw new NotFoundError(`Unknown biller: ${input.billerCode}`);
  }

  async queryStatus(input: {
    billerCode: string;
    reference: string;
  }): Promise<{ outcome: StatusQueryOutcome }> {
    const code = input.billerCode.trim().toUpperCase();

    if (code === 'ELECTROCO') {
      const res = await this.getWithTimeout(
        `${this.config.baseUrl}/electroco/v1/payments/${encodeURIComponent(input.reference)}`,
      );
      if (!res.ok) {
        return { outcome: 'PENDING' };
      }
      const data = (await res.json()) as {
        status: 'PAID' | 'REFUSED' | 'NOT_FOUND';
      };
      if (data.status === 'PAID') return { outcome: 'CONFIRMED' };
      if (data.status === 'REFUSED') return { outcome: 'REFUSED' };
      return { outcome: 'NOT_FOUND' };
    }

    if (code === 'AQUACO') {
      const res = await this.postWithTimeout(
        `${this.config.baseUrl}/aquaco/soap`,
        { 'Content-Type': 'application/xml' },
        `<StatusRequest><Ref>${input.reference}</Ref></StatusRequest>`,
      );
      if (!res.ok) {
        return { outcome: 'PENDING' };
      }
      const xml = await res.text();
      const status = extractXmlTag(xml, 'Status');
      if (status === 'PAID') return { outcome: 'CONFIRMED' };
      if (status === 'REFUSED') return { outcome: 'REFUSED' };
      return { outcome: 'NOT_FOUND' };
    }

    if (code === 'TOPUPNET') {
      const res = await this.getWithTimeout(
        `${this.config.baseUrl}/topupnet/payments/${encodeURIComponent(input.reference)}`,
      );
      if (!res.ok) {
        return { outcome: 'PENDING' };
      }
      const data = (await res.json()) as {
        status: 'PAID' | 'REFUSED' | 'PENDING' | 'NOT_FOUND';
      };
      if (data.status === 'PAID') return { outcome: 'CONFIRMED' };
      if (data.status === 'REFUSED') return { outcome: 'REFUSED' };
      if (data.status === 'PENDING') return { outcome: 'PENDING' };
      return { outcome: 'NOT_FOUND' };
    }

    throw new NotFoundError(`Unknown biller: ${input.billerCode}`);
  }
}

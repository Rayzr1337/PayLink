import { Money } from '../../../../shared';
import {
  loadBillerConfig,
  type ElectroCoApiVersion,
} from '../../../../shared/config/biller.config';
import type {
  BillerAdapter,
  BillerHttpClient,
  BillerInquiryInput,
  BillerPayInput,
  BillerPayResult,
  BillerStatusQueryInput,
  BillerStatusQueryResult,
} from '../../domain/biller-adapter.interface';
import { ElectroCoV2Adapter } from './electroco-v2.adapter';

export interface ElectroCoAdapterOptions {
  version?: ElectroCoApiVersion;
  secret?: string;
}

export class ElectroCoAdapter implements BillerAdapter {
  readonly billerCode = 'ELECTROCO';
  private readonly v2Adapter: ElectroCoV2Adapter | null;

  constructor(
    private readonly http: BillerHttpClient,
    private readonly baseUrl: string,
    options?: ElectroCoAdapterOptions,
  ) {
    const config =
      options?.version === undefined || options?.secret === undefined
        ? loadBillerConfig()
        : null;
    const version = options?.version ?? config?.electroCoApiVersion ?? 'v1';
    const secret =
      options?.secret ?? config?.electroCoV2Secret ?? 'dev-electroco-v2-secret';
    this.v2Adapter =
      version === 'v2' ? new ElectroCoV2Adapter(http, baseUrl, secret) : null;
  }

  async inquiry(input: BillerInquiryInput): Promise<{ amountDue: Money }> {
    if (this.v2Adapter) {
      return this.v2Adapter.inquiry(input);
    }
    const res = await this.http.request({
      url: `${this.baseUrl}/electroco/v1/inquiry`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meterNumber: input.fields.meterNumber ?? '' }),
    });

    if (!res.ok) {
      throw new Error(`ElectroCo inquiry failed with status ${res.status}`);
    }

    const data = JSON.parse(res.bodyText) as { amountDue: string };
    return { amountDue: Money.of(data.amountDue) };
  }

  async pay(input: BillerPayInput): Promise<BillerPayResult> {
    if (this.v2Adapter) {
      return this.v2Adapter.pay(input);
    }
    const res = await this.http.request({
      url: `${this.baseUrl}/electroco/v1/pay`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference: input.reference,
        meterNumber: input.fields.meterNumber ?? '',
        amount: input.amount.toString(),
      }),
    });

    if (!res.ok) {
      return {
        outcome: 'REFUSED',
        reason: `ElectroCo HTTP ${res.status}`,
      };
    }

    const data = JSON.parse(res.bodyText) as {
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

  async queryStatus(
    input: BillerStatusQueryInput,
  ): Promise<BillerStatusQueryResult> {
    if (this.v2Adapter) {
      return this.v2Adapter.queryStatus(input);
    }
    const res = await this.http.request({
      url: `${this.baseUrl}/electroco/v1/payments/${encodeURIComponent(input.reference)}`,
      method: 'GET',
    });

    if (!res.ok) {
      return { outcome: 'PENDING' };
    }

    const data = JSON.parse(res.bodyText) as {
      status: 'PAID' | 'REFUSED' | 'NOT_FOUND';
    };

    if (data.status === 'PAID') return { outcome: 'CONFIRMED' };
    if (data.status === 'REFUSED') return { outcome: 'REFUSED' };
    return { outcome: 'NOT_FOUND' };
  }
}

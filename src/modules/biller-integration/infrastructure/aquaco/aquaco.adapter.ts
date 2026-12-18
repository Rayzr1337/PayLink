import { Money } from '../../../../shared';
import type {
  BillerAdapter,
  BillerHttpClient,
  BillerInquiryInput,
  BillerPayInput,
  BillerPayResult,
  BillerStatusQueryInput,
  BillerStatusQueryResult,
} from '../../domain/biller-adapter.interface';

const AQUACO_ERROR_REASONS: Record<string, string> = {
  E101: 'E101: Payment amount exceeds bill amount',
  E500: 'E500: Internal error at AquaCo',
};

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function extractXmlTag(xml: string, tagName: string): string | null {
  const regex = new RegExp(
    `<(?:[\\w-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${tagName}>`,
    'i',
  );
  const match = regex.exec(xml);
  return match ? match[1].trim() : null;
}

export class AquaCoAdapter implements BillerAdapter {
  readonly billerCode = 'AQUACO';

  constructor(
    private readonly http: BillerHttpClient,
    private readonly baseUrl: string,
  ) {}

  async inquiry(input: BillerInquiryInput): Promise<{ amountDue: Money }> {
    const accountNo = input.fields.AccountNo ?? input.fields.accountNo ?? '';
    const res = await this.http.request({
      url: `${this.baseUrl}/aquaco/soap`,
      method: 'POST',
      headers: { 'Content-Type': 'application/xml' },
      body: `<InquiryRequest><AccountNo>${escapeXml(accountNo)}</AccountNo></InquiryRequest>`,
    });

    if (!res.ok) {
      throw new Error(`AquaCo inquiry failed with status ${res.status}`);
    }

    const amountDue = extractXmlTag(res.bodyText, 'AmountDue');
    if (!amountDue) {
      throw new Error('AquaCo inquiry response missing AmountDue');
    }

    return { amountDue: Money.of(amountDue) };
  }

  async pay(input: BillerPayInput): Promise<BillerPayResult> {
    const accountNo = input.fields.AccountNo ?? input.fields.accountNo ?? '';
    const res = await this.http.request({
      url: `${this.baseUrl}/aquaco/soap`,
      method: 'POST',
      headers: { 'Content-Type': 'application/xml' },
      body: `<PayRequest><Ref>${escapeXml(input.reference)}</Ref><AccountNo>${escapeXml(accountNo)}</AccountNo><Amount>${escapeXml(input.amount.toString())}</Amount></PayRequest>`,
    });

    if (!res.ok) {
      return {
        outcome: 'REFUSED',
        reason: `AquaCo HTTP ${res.status}`,
      };
    }

    const responseCode = extractXmlTag(res.bodyText, 'Code') ?? 'E500';
    if (responseCode === '00') {
      const receiptId = extractXmlTag(res.bodyText, 'ReceiptId') ?? undefined;
      return { outcome: 'CONFIRMED', billerReference: receiptId };
    }

    const message = extractXmlTag(res.bodyText, 'Message');
    const mapped =
      AQUACO_ERROR_REASONS[responseCode] ?? `AquaCo error ${responseCode}`;

    return {
      outcome: 'REFUSED',
      reason: message ? `${responseCode}: ${message}` : mapped,
    };
  }

  async queryStatus(
    input: BillerStatusQueryInput,
  ): Promise<BillerStatusQueryResult> {
    const res = await this.http.request({
      url: `${this.baseUrl}/aquaco/soap`,
      method: 'POST',
      headers: { 'Content-Type': 'application/xml' },
      body: `<StatusRequest><Ref>${escapeXml(input.reference)}</Ref></StatusRequest>`,
    });

    if (!res.ok) {
      return { outcome: 'PENDING' };
    }

    const status = extractXmlTag(res.bodyText, 'Status');
    if (status === 'PAID') return { outcome: 'CONFIRMED' };
    if (status === 'REFUSED') return { outcome: 'REFUSED' };
    return { outcome: 'NOT_FOUND' };
  }
}

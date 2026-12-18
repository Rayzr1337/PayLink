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

export class TopUpNetAdapter implements BillerAdapter {
  readonly billerCode = 'TOPUPNET';

  constructor(
    private readonly http: BillerHttpClient,
    private readonly baseUrl: string,
    private readonly callbackBaseUrl: string | (() => string),
  ) {}

  async inquiry(_input: BillerInquiryInput): Promise<{ amountDue: Money }> {
    return { amountDue: Money.zero() };
  }

  async pay(input: BillerPayInput): Promise<BillerPayResult> {
    const resolvedCallbackBase =
      typeof this.callbackBaseUrl === 'function'
        ? this.callbackBaseUrl()
        : this.callbackBaseUrl;
    const res = await this.http.request({
      url: `${this.baseUrl}/topupnet/topup`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference: input.reference,
        phoneNumber: input.fields.phoneNumber ?? '',
        amount: input.amount.toString(),
        callbackUrl: `${resolvedCallbackBase}/callbacks/topupnet`,
      }),
    });

    if (res.status === 202 || res.ok) {
      return { outcome: 'ACCEPTED_ASYNC' };
    }

    return {
      outcome: 'REFUSED',
      reason: `TopUpNet HTTP ${res.status}`,
    };
  }

  async queryStatus(
    input: BillerStatusQueryInput,
  ): Promise<BillerStatusQueryResult> {
    const res = await this.http.request({
      url: `${this.baseUrl}/topupnet/payments/${encodeURIComponent(input.reference)}`,
      method: 'GET',
    });

    if (!res.ok) {
      return { outcome: 'PENDING' };
    }

    const data = JSON.parse(res.bodyText) as {
      status: 'PAID' | 'REFUSED' | 'PENDING' | 'NOT_FOUND';
    };

    if (data.status === 'PAID') return { outcome: 'CONFIRMED' };
    if (data.status === 'REFUSED') return { outcome: 'REFUSED' };
    if (data.status === 'PENDING') return { outcome: 'PENDING' };
    return { outcome: 'NOT_FOUND' };
  }
}

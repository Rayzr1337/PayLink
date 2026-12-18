import { createHmac } from 'node:crypto';
import { Money } from '../../../../shared';
import type {
  BillerAdapter,
  BillerHttpClient,
  BillerInquiryInput,
  BillerPayInput,
  BillerPayResult,
  BillerStatusQueryInput,
  BillerStatusQueryResult,
  HttpResponse,
} from '../../domain/biller-adapter.interface';

export function egpToPiasters(amount: Money): number {
  const text = amount.toString();
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const [wholePart, fracPart = '00'] = unsigned.split('.');
  const whole = Number.parseInt(wholePart, 10);
  const frac = Number.parseInt(fracPart.padEnd(2, '0').slice(0, 2), 10);
  const piasters = whole * 100 + frac;
  return negative ? -piasters : piasters;
}

export function piastersToMoney(piasters: number): Money {
  if (!Number.isInteger(piasters)) {
    throw new Error(`Piasters must be an integer: ${piasters}`);
  }
  const sign = piasters < 0 ? '-' : '';
  const abs = Math.abs(piasters);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return Money.of(`${sign}${whole}.${frac}`);
}

export function signElectroCoV2Body(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

export class ElectroCoV2Adapter implements BillerAdapter {
  readonly billerCode = 'ELECTROCO';

  constructor(
    private readonly http: BillerHttpClient,
    private readonly baseUrl: string,
    private readonly secret: string,
  ) {}

  private requestSigned(
    path: string,
    method: 'GET' | 'POST',
    payload?: Record<string, unknown>,
  ): Promise<HttpResponse> {
    const body =
      payload === undefined ? undefined : JSON.stringify(payload);
    return this.http.request({
      url: `${this.baseUrl}${path}`,
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        'X-Signature': signElectroCoV2Body(body ?? '', this.secret),
      },
      ...(body === undefined ? {} : { body }),
    });
  }

  async inquiry(input: BillerInquiryInput): Promise<{ amountDue: Money }> {
    const res = await this.requestSigned('/electroco/v2/inquiry', 'POST', {
      meter_no: input.fields.meterNumber ?? '',
    });

    if (!res.ok) {
      throw new Error(`ElectroCo v2 inquiry failed with status ${res.status}`);
    }

    const data = JSON.parse(res.bodyText) as { amount_due_piasters: number };
    return { amountDue: piastersToMoney(data.amount_due_piasters) };
  }

  async pay(input: BillerPayInput): Promise<BillerPayResult> {
    const res = await this.requestSigned('/electroco/v2/pay', 'POST', {
      payment_ref: input.reference,
      meter_no: input.fields.meterNumber ?? '',
      amount_piasters: egpToPiasters(input.amount),
    });

    if (!res.ok) {
      return {
        outcome: 'REFUSED',
        reason: `ElectroCo v2 HTTP ${res.status}`,
      };
    }

    const data = JSON.parse(res.bodyText) as {
      status: 'PAID' | 'REFUSED';
      receipt_id?: string | null;
      reason?: string;
    };

    if (data.status === 'PAID') {
      return {
        outcome: 'CONFIRMED',
        billerReference: data.receipt_id ?? undefined,
      };
    }

    return {
      outcome: 'REFUSED',
      reason: data.reason ?? 'ElectroCo v2 refused payment',
    };
  }

  async queryStatus(
    input: BillerStatusQueryInput,
  ): Promise<BillerStatusQueryResult> {
    const res = await this.requestSigned(
      `/electroco/v2/payments/${encodeURIComponent(input.reference)}`,
      'GET',
    );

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

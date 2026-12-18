import type { Money } from '../../../shared/money';

export interface PaymentLookupRecord {
  readonly reference: string;
  readonly billerCode: string;
  readonly billAmount: Money;
  readonly status: string;
}

export interface UnknownPaymentRecord {
  readonly reference: string;
  readonly billAmount: Money;
}

export interface PaymentLookupPort {
  findByReference(reference: string): Promise<PaymentLookupRecord | null>;
  listUnknownByBillerAndDate(
    billerCode: string,
    date: string,
  ): Promise<UnknownPaymentRecord[]>;
}

export const PAYMENT_LOOKUP_PORT = Symbol('PAYMENT_LOOKUP_PORT');

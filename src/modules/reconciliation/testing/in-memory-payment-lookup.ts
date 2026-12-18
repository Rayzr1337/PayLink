import type { Money } from '../../../shared/money';
import type {
  PaymentLookupPort,
  PaymentLookupRecord,
  UnknownPaymentRecord,
} from '../application/payment-lookup.port';

export interface InMemoryStoredPayment extends PaymentLookupRecord {
  readonly date: string;
}

export class InMemoryPaymentLookup implements PaymentLookupPort {
  private readonly payments = new Map<string, InMemoryStoredPayment>();

  constructor(initial: readonly InMemoryStoredPayment[] = []) {
    for (const payment of initial) {
      this.payments.set(payment.reference, { ...payment });
    }
  }

  add(payment: InMemoryStoredPayment): void {
    this.payments.set(payment.reference, { ...payment });
  }

  async findByReference(reference: string): Promise<PaymentLookupRecord | null> {
    const found = this.payments.get(reference);
    if (!found) {
      return null;
    }
    return {
      reference: found.reference,
      billerCode: found.billerCode,
      billAmount: found.billAmount,
      status: found.status,
    };
  }

  async listUnknownByBillerAndDate(
    billerCode: string,
    date: string,
  ): Promise<UnknownPaymentRecord[]> {
    const results: Array<{ reference: string; billAmount: Money }> = [];
    for (const payment of this.payments.values()) {
      if (
        payment.billerCode === billerCode &&
        payment.date === date &&
        payment.status === 'UNKNOWN'
      ) {
        results.push({
          reference: payment.reference,
          billAmount: payment.billAmount,
        });
      }
    }
    return results;
  }
}

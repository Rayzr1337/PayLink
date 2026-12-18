import { NotFoundError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import type { PaymentQueryPort } from '../../../shared/ports';
import type { Payment } from '../domain/payment';
import { PaymentStatus } from '../domain/payment-status';
import {
  ConcurrentTransitionError,
  DuplicatePaymentError,
  type PaymentRepository,
} from '../application/payment-repository';

const COUNTED_IN_DAILY_SPEND = new Set<PaymentStatus>([
  PaymentStatus.FUNDS_HELD,
  PaymentStatus.SENT_TO_BILLER,
  PaymentStatus.UNKNOWN,
  PaymentStatus.COMPLETED,
]);

export class InMemoryPaymentRepository implements PaymentRepository {
  private readonly payments = new Map<string, Payment>();
  private readonly idempotencyIndex = new Map<string, string>();

  async create(payment: Payment): Promise<void> {
    const idempotencyKey = this.idempotencyKey(
      payment.userId,
      payment.idempotencyKey,
    );
    if (this.idempotencyIndex.has(idempotencyKey)) {
      throw new DuplicatePaymentError();
    }
    if (this.payments.has(payment.reference)) {
      throw new DuplicatePaymentError(
        `Payment reference already exists: ${payment.reference}`,
      );
    }

    payment.markHistoryPersisted();
    this.payments.set(payment.reference, payment.clone());
    this.idempotencyIndex.set(idempotencyKey, payment.reference);
  }

  async save(payment: Payment, expectedStatus: PaymentStatus): Promise<void> {
    const stored = this.payments.get(payment.reference);
    if (!stored) {
      throw new NotFoundError(
        `Payment not found for reference ${payment.reference}`,
      );
    }
    if (stored.status !== expectedStatus) {
      throw new ConcurrentTransitionError(
        `Expected ${expectedStatus} but stored status is ${stored.status}`,
      );
    }

    payment.markHistoryPersisted();
    this.payments.set(payment.reference, payment.clone());
  }

  async findByReference(reference: string): Promise<Payment | null> {
    return this.payments.get(reference)?.clone() ?? null;
  }

  async findByIdempotency(
    userId: string,
    key: string,
  ): Promise<Payment | null> {
    const reference = this.idempotencyIndex.get(
      this.idempotencyKey(userId, key),
    );
    if (!reference) {
      return null;
    }
    return this.payments.get(reference)?.clone() ?? null;
  }

  async countCreatedSince(userId: string, since: Date): Promise<number> {
    const threshold = since.getTime();
    let count = 0;
    for (const payment of this.payments.values()) {
      if (
        payment.userId === userId &&
        payment.createdAt.getTime() >= threshold
      ) {
        count += 1;
      }
    }
    return count;
  }

  async sumTotalsSince(userId: string, since: Date): Promise<Money> {
    const threshold = since.getTime();
    let total = Money.zero();
    for (const payment of this.payments.values()) {
      if (
        payment.userId === userId &&
        payment.createdAt.getTime() >= threshold &&
        COUNTED_IN_DAILY_SPEND.has(payment.status)
      ) {
        total = total.add(payment.total());
      }
    }
    return total;
  }

  private idempotencyKey(userId: string, key: string): string {
    return `${userId}\u0000${key}`;
  }
}

export class PaymentQuery implements PaymentQueryPort {
  constructor(private readonly repository: PaymentRepository) {}

  async countAttemptsSince(userId: string, since: Date): Promise<number> {
    return this.repository.countCreatedSince(userId, since);
  }

  async sumSpentToday(userId: string, utcDayStart: Date): Promise<Money> {
    return this.repository.sumTotalsSince(userId, utcDayStart);
  }
}

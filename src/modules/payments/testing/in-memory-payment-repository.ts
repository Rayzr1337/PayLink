import { NotFoundError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import type { PaymentQueryPort } from '../../../shared/ports';
import type { Payment } from '../domain/payment';
import { PaymentStatus } from '../domain/payment-status';
import {
  ConcurrentTransitionError,
  DuplicatePaymentError,
  RefundRequestConflictError,
  type RefundRequestRecord,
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
  private readonly refundRequests = new Map<string, RefundRequestRecord>();

  snapshot(): () => void {
    const payments = new Map(
      [...this.payments].map(([reference, payment]) => [
        reference,
        payment.clone(),
      ]),
    );
    const idempotencyIndex = new Map(this.idempotencyIndex);
    const refundRequests = new Map(
      [...this.refundRequests].map(([paymentId, request]) => [
        paymentId,
        this.copyRefundRequest(request),
      ]),
    );
    return () => {
      this.payments.clear();
      for (const [reference, payment] of payments) {
        this.payments.set(reference, payment);
      }
      this.idempotencyIndex.clear();
      for (const [key, reference] of idempotencyIndex) {
        this.idempotencyIndex.set(key, reference);
      }
      this.refundRequests.clear();
      for (const [paymentId, request] of refundRequests) {
        this.refundRequests.set(paymentId, request);
      }
    };
  }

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

  async listUnknownByBillerAndDate(
    billerCode: string,
    date: string,
  ): Promise<Payment[]> {
    return [...this.payments.values()]
      .filter(
        (payment) =>
          payment.billerCode === billerCode &&
          payment.status === PaymentStatus.UNKNOWN &&
          payment.createdAt.toISOString().slice(0, 10) === date,
      )
      .map((payment) => payment.clone());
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

  async createRefundRequest(request: RefundRequestRecord): Promise<void> {
    if (this.refundRequests.has(request.paymentId)) {
      throw new RefundRequestConflictError();
    }
    this.refundRequests.set(request.paymentId, this.copyRefundRequest(request));
  }

  async findRefundRequest(
    paymentId: string,
  ): Promise<RefundRequestRecord | null> {
    const request = this.refundRequests.get(paymentId);
    return request ? this.copyRefundRequest(request) : null;
  }

  async approveRefundRequest(
    paymentId: string,
    approvedByUserId: string,
    approvedAtUtc: Date,
  ): Promise<void> {
    const request = this.refundRequests.get(paymentId);
    if (!request || request.status !== 'REQUESTED') {
      throw new RefundRequestConflictError();
    }
    this.refundRequests.set(paymentId, {
      ...request,
      approvedByUserId,
      approvedAtUtc: new Date(approvedAtUtc),
      status: 'APPROVED',
    });
  }

  private copyRefundRequest(request: RefundRequestRecord): RefundRequestRecord {
    return {
      ...request,
      requestedAtUtc: new Date(request.requestedAtUtc),
      ...(request.approvedAtUtc
        ? { approvedAtUtc: new Date(request.approvedAtUtc) }
        : {}),
    };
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

import { DomainError } from '../../../shared/errors';
import type { Money } from '../../../shared/money';
import type { Payment } from '../domain/payment';
import type { PaymentStatus } from '../domain/payment-status';

export class DuplicatePaymentError extends DomainError {
  constructor(
    message = 'A payment already exists for this user and idempotency key',
  ) {
    super('DUPLICATE_PAYMENT', message);
  }
}

export class ConcurrentTransitionError extends DomainError {
  constructor(
    message = 'Payment status changed since this transition was prepared',
  ) {
    super('CONCURRENT_TRANSITION', message);
  }
}

export type RefundRequestStatus = 'REQUESTED' | 'APPROVED';

export interface RefundRequestRecord {
  refundRequestId: string;
  paymentId: string;
  requestedByUserId: string;
  approvedByUserId?: string;
  reason: string;
  status: RefundRequestStatus;
  requestedAtUtc: Date;
  approvedAtUtc?: Date;
}

export class RefundRequestConflictError extends DomainError {
  constructor(message = 'A refund request already exists or was approved') {
    super('REFUND_REQUEST_CONFLICT', message);
  }
}

export const PAYMENT_REPOSITORY = Symbol('PAYMENT_REPOSITORY');

export interface PaymentRepository {
  create(payment: Payment): Promise<void>;
  save(payment: Payment, expectedStatus: PaymentStatus): Promise<void>;
  findByReference(reference: string): Promise<Payment | null>;
  listUnknownByBillerAndDate(
    billerCode: string,
    date: string,
  ): Promise<Payment[]>;
  findByIdempotency(
    userId: string,
    key: string,
  ): Promise<Payment | null>;
  countCreatedSince(userId: string, since: Date): Promise<number>;
  sumTotalsSince(userId: string, since: Date): Promise<Money>;
  createRefundRequest(request: RefundRequestRecord): Promise<void>;
  findRefundRequest(paymentId: string): Promise<RefundRequestRecord | null>;
  approveRefundRequest(
    paymentId: string,
    approvedByUserId: string,
    approvedAtUtc: Date,
  ): Promise<void>;
}

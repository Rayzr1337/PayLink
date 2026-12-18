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

export const PAYMENT_REPOSITORY = Symbol('PAYMENT_REPOSITORY');

export interface PaymentRepository {
  create(payment: Payment): Promise<void>;
  save(payment: Payment, expectedStatus: PaymentStatus): Promise<void>;
  findByReference(reference: string): Promise<Payment | null>;
  findByIdempotency(
    userId: string,
    key: string,
  ): Promise<Payment | null>;
  countCreatedSince(userId: string, since: Date): Promise<number>;
  sumTotalsSince(userId: string, since: Date): Promise<Money>;
}

import { InvalidTransitionError } from '../../../shared/errors';
import { PaymentStatus } from './payment-status';

export abstract class PaymentState {
  abstract readonly status: PaymentStatus;
  abstract readonly allowedTransitions: readonly PaymentStatus[];

  get isFinal(): boolean {
    return this.allowedTransitions.length === 0;
  }

  canTransitionTo(next: PaymentStatus): boolean {
    return this.allowedTransitions.includes(next);
  }

  assertCanTransitionTo(next: PaymentStatus): void {
    if (!this.canTransitionTo(next)) {
      throw new InvalidTransitionError(
        `Cannot transition from ${this.status} to ${next}`,
      );
    }
  }

  static forStatus(status: PaymentStatus): PaymentState {
    switch (status) {
      case PaymentStatus.INITIATED:
        return new InitiatedState();
      case PaymentStatus.FUNDS_HELD:
        return new FundsHeldState();
      case PaymentStatus.SENT_TO_BILLER:
        return new SentToBillerState();
      case PaymentStatus.COMPLETED:
        return new CompletedState();
      case PaymentStatus.FAILED:
        return new FailedState();
      case PaymentStatus.UNKNOWN:
        return new UnknownState();
      case PaymentStatus.REJECTED:
        return new RejectedState();
      case PaymentStatus.REFUNDED:
        return new RefundedState();
      default:
        throw new Error(`Unknown payment status: ${status}`);
    }
  }
}

export class InitiatedState extends PaymentState {
  readonly status = PaymentStatus.INITIATED;
  readonly allowedTransitions = [
    PaymentStatus.FUNDS_HELD,
    PaymentStatus.REJECTED,
  ] as const;
}

export class FundsHeldState extends PaymentState {
  readonly status = PaymentStatus.FUNDS_HELD;
  readonly allowedTransitions = [PaymentStatus.SENT_TO_BILLER] as const;
}

export class SentToBillerState extends PaymentState {
  readonly status = PaymentStatus.SENT_TO_BILLER;
  readonly allowedTransitions = [
    PaymentStatus.COMPLETED,
    PaymentStatus.FAILED,
    PaymentStatus.UNKNOWN,
  ] as const;
}

export class CompletedState extends PaymentState {
  readonly status = PaymentStatus.COMPLETED;
  readonly allowedTransitions = [PaymentStatus.REFUNDED] as const;
}

export class FailedState extends PaymentState {
  readonly status = PaymentStatus.FAILED;
  readonly allowedTransitions = [PaymentStatus.REFUNDED] as const;
}

export class UnknownState extends PaymentState {
  readonly status = PaymentStatus.UNKNOWN;
  readonly allowedTransitions = [
    PaymentStatus.COMPLETED,
    PaymentStatus.FAILED,
  ] as const;
}

export class RejectedState extends PaymentState {
  readonly status = PaymentStatus.REJECTED;
  readonly allowedTransitions = [] as const;
}

export class RefundedState extends PaymentState {
  readonly status = PaymentStatus.REFUNDED;
  readonly allowedTransitions = [] as const;
}

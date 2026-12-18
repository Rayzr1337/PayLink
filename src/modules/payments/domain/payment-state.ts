import { InvalidTransitionError } from '../../../shared/errors';
import { PaymentStatus } from './payment-status';

export abstract class PaymentState {
  protected constructor(
    readonly status: PaymentStatus,
    readonly allowedTransitions: readonly PaymentStatus[],
  ) {}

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
        throw new Error(`Unknown payment status: ${String(status)}`);
    }
  }
}

export class InitiatedState extends PaymentState {
  constructor() {
    super(PaymentStatus.INITIATED, [
      PaymentStatus.FUNDS_HELD,
      PaymentStatus.REJECTED,
    ]);
  }
}

export class FundsHeldState extends PaymentState {
  constructor() {
    super(PaymentStatus.FUNDS_HELD, [PaymentStatus.SENT_TO_BILLER]);
  }
}

export class SentToBillerState extends PaymentState {
  constructor() {
    super(PaymentStatus.SENT_TO_BILLER, [
      PaymentStatus.COMPLETED,
      PaymentStatus.FAILED,
      PaymentStatus.UNKNOWN,
    ]);
  }
}

export class CompletedState extends PaymentState {
  constructor() {
    super(PaymentStatus.COMPLETED, [PaymentStatus.REFUNDED]);
  }
}

export class FailedState extends PaymentState {
  constructor() {
    super(PaymentStatus.FAILED, [PaymentStatus.REFUNDED]);
  }
}

export class UnknownState extends PaymentState {
  constructor() {
    super(PaymentStatus.UNKNOWN, [
      PaymentStatus.COMPLETED,
      PaymentStatus.FAILED,
    ]);
  }
}

export class RejectedState extends PaymentState {
  constructor() {
    super(PaymentStatus.REJECTED, []);
  }
}

export class RefundedState extends PaymentState {
  constructor() {
    super(PaymentStatus.REFUNDED, []);
  }
}

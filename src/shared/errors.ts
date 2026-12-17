export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class InvalidTransitionError extends DomainError {
  constructor(message = 'Invalid payment state transition') {
    super('INVALID_TRANSITION', message);
  }
}

export class InsufficientFundsError extends DomainError {
  constructor(message = 'Insufficient available balance') {
    super('INSUFFICIENT_FUNDS', message);
  }
}

export class IdempotencyConflictError extends DomainError {
  constructor(message = 'Idempotency key reused with different payment details') {
    super('IDEMPOTENCY_CONFLICT', message);
  }
}

export class NotFoundError extends DomainError {
  constructor(message = 'Resource not found') {
    super('NOT_FOUND', message);
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = 'Forbidden') {
    super('FORBIDDEN', message);
  }
}

export class BusinessRuleError extends DomainError {
  constructor(
    readonly rule: string,
    readonly reason: string,
    message = `${rule}: ${reason}`,
  ) {
    super('BUSINESS_RULE', message);
  }
}

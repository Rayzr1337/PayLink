export class InsufficientFundsError extends Error {
  constructor(
    public readonly requestedAmount: string,
    public readonly availableAmount: string,
  ) {
    super(
      `Insufficient funds. Requested: ${requestedAmount}, available: ${availableAmount}.`,
    );

    this.name = 'InsufficientFundsError';

    Object.setPrototypeOf(this, InsufficientFundsError.prototype);
  }
}
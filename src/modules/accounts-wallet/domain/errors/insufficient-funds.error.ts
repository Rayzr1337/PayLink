import { InsufficientFundsError as SharedInsufficientFundsError } from '../../../../shared/errors';

export class InsufficientFundsError extends SharedInsufficientFundsError {
  constructor(
    public readonly requestedAmount: string,
    public readonly availableAmount: string,
  ) {
    super(
      `Insufficient funds. Requested: ${requestedAmount}, available: ${availableAmount}.`,
    );
  }
}

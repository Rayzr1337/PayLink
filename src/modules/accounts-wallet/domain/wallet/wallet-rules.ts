import type { Money } from '../../../../shared/money';
import { InsufficientFundsError } from '../errors/insufficient-funds.error';
import { InvalidAmountError } from '../errors/invalid-amount.error';

const ZERO = '0.00';

export function assertPositiveAmount(amount: Money, label = 'amount'): void {
  if (amount.isNegative() || amount.toString() === ZERO) {
    throw new InvalidAmountError(`${label} must be greater than zero`);
  }
}

export function assertNonNegativeAmount(
  amount: Money,
  label = 'amount',
): void {
  if (amount.isNegative()) {
    throw new InvalidAmountError(`${label} cannot be negative`);
  }
}

export function assertSufficientAvailable(
  available: Money,
  requested: Money,
): void {
  if (available.isLessThan(requested)) {
    throw new InsufficientFundsError(
      requested.toString(),
      available.toString(),
    );
  }
}

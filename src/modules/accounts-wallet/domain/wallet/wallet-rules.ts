import { Money } from '../../../../shared/money';
import { InsufficientFundsError } from '../errors/insufficient-funds.error';
import { InvalidAmountError } from '../errors/invalid-amount.error';
import { InvalidInputError } from '../errors/invalid-input.error';

const ZERO = '0.00';
const AMOUNT_INPUT_PATTERN = /^\d+(\.\d{1,2})?$/;

export function parseAmountInput(value: unknown): Money {
  if (typeof value !== 'string') {
    throw new InvalidAmountError('Amount must be a decimal string');
  }
  const trimmed = value.trim();
  if (!AMOUNT_INPUT_PATTERN.test(trimmed)) {
    throw new InvalidAmountError('Amount must be a positive decimal with up to 2 decimal places');
  }
  const amount = Money.of(trimmed);
  assertPositiveAmount(amount);
  return amount;
}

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

export function assertValidIdempotencyKey(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new InvalidInputError('Idempotency-Key header is required');
  }
  return value.trim();
}

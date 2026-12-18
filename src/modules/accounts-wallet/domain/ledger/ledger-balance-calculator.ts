import { Money } from '../../../../shared/money';
import {
  getLedgerEntryEffect,
  LedgerEntryType,
} from './ledger-entry-effects';

export interface LedgerEntryForCalculation {
  type: LedgerEntryType;
  amount: string;
}

export interface WalletBalances {
  availableBalance: string;
  heldBalance: string;
}

/**
 * Converts a positive monetary amount into Money.
 * Rejects invalid, zero, negative, or more-than-two-decimal amounts.
 */
function toMoney(amount: string): Money {
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
    throw new Error(`Invalid ledger amount: ${amount}`);
  }

  const value = Money.of(amount);

  if (value.equals(Money.zero())) {
    throw new Error('Ledger amounts must be greater than zero.');
  }

  return value;
}

/**
 * Calculates wallet balances from immutable ledger entries using exact Money.
 *
 * All amounts stored in the ledger are positive.
 * Entry types determine their effects on available and held balances.
 */
export function calculateWalletBalances(
  entries: readonly LedgerEntryForCalculation[],
): WalletBalances {
  let available = Money.zero();
  let held = Money.zero();

  for (const entry of entries) {
    const effect = getLedgerEntryEffect(entry.type);
    const amount = toMoney(entry.amount);

    if (effect.available === 1) {
      available = available.add(amount);
    } else if (effect.available === -1) {
      available = available.subtract(amount);
    }

    if (effect.held === 1) {
      held = held.add(amount);
    } else if (effect.held === -1) {
      held = held.subtract(amount);
    }
  }

  if (available.isNegative()) {
    throw new Error('Ledger produces a negative available balance.');
  }

  if (held.isNegative()) {
    throw new Error('Ledger produces a negative held balance.');
  }

  return {
    availableBalance: available.toString(),
    heldBalance: held.toString(),
  };
}

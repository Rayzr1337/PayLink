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
 * Converts a positive monetary amount into integer cents.
 * Rejects invalid, zero, negative, or more-than-two-decimal amounts.
 */
function toCents(amount: string): bigint {
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
    throw new Error(`Invalid ledger amount: ${amount}`);
  }

  const [whole, fraction = ''] = amount.split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));

  if (cents <= 0n) {
    throw new Error('Ledger amounts must be greater than zero.');
  }

  return cents;
}

/**
 * Formats integer cents as a decimal monetary string.
 */
function fromCents(cents: bigint): string {
  const sign = cents < 0n ? '-' : '';
  const absolute = cents < 0n ? -cents : cents;

  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');

  return `${sign}${whole}.${fraction}`;
}

/**
 * Calculates wallet balances from immutable ledger entries.
 *
 * All amounts stored in the ledger are positive.
 * Entry types determine their effects on available and held balances.
 */
export function calculateWalletBalances(
  entries: readonly LedgerEntryForCalculation[],
): WalletBalances {
  let available = 0n;
  let held = 0n;

  for (const entry of entries) {
    const effect = getLedgerEntryEffect(entry.type);
    const amount = toCents(entry.amount);

    available += BigInt(effect.available) * amount;
    held += BigInt(effect.held) * amount;
  }

  if (available < 0n) {
    throw new Error('Ledger produces a negative available balance.');
  }

  if (held < 0n) {
    throw new Error('Ledger produces a negative held balance.');
  }

  return {
    availableBalance: fromCents(available),
    heldBalance: fromCents(held),
  };
}
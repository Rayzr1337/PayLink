/**
 * Domain-level ledger types.
 * These correspond to the LedgerEntryType values in the Prisma schema.
 * The domain must not import Prisma.
 */
export type LedgerEntryType =
  | 'TOP_UP'
  | 'HOLD'
  | 'HOLD_RELEASE'
  | 'CHARGE'
  | 'FEE_INCOME'
  | 'COMMISSION'
  | 'REFUND';

export interface LedgerEntryEffect {
  available: 1 | 0 | -1;
  held: 1 | 0 | -1;
}

export const LEDGER_ENTRY_EFFECTS: Record<
  LedgerEntryType,
  LedgerEntryEffect
> = {
  TOP_UP: { available: 1, held: 0 },
  HOLD: { available: -1, held: 1 },
  HOLD_RELEASE: { available: 1, held: -1 },
  CHARGE: { available: 0, held: -1 },
  FEE_INCOME: { available: 1, held: 0 },
  COMMISSION: { available: 1, held: 0 },
  REFUND: { available: 1, held: 0 },
};

export function getLedgerEntryEffect(
  type: LedgerEntryType,
): LedgerEntryEffect {
  return LEDGER_ENTRY_EFFECTS[type];
}
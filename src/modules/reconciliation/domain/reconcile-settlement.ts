import type { Money } from '../../../shared/money';
import type { ParsedSettlementRow } from './settlement-csv.parser';

export interface ReconcilePaymentSnapshot {
  readonly reference: string;
  readonly billerCode: string;
  readonly billAmount: Money;
  readonly status: string;
}

export interface ReconcileUnknownPayment {
  readonly reference: string;
  readonly billAmount: Money;
}

export interface ReconcileBillerResultAction {
  readonly reference: string;
  readonly outcome: 'CONFIRMED' | 'REFUSED';
  readonly source: 'SETTLEMENT';
  readonly reason?: string;
}

export interface ReconcileDifferenceRecord {
  readonly externalReference: string;
  readonly differenceType: string;
  readonly amount: Money;
  readonly details: string;
}

export interface ReconcileSettlementOutcome {
  readonly billerResultActions: readonly ReconcileBillerResultAction[];
  readonly differences: readonly ReconcileDifferenceRecord[];
}

const REFUSED_REASON = 'Settlement file marks payment as refused';
const MISSING_FROM_FILE_REASON = 'Payment absent from settlement file';

export function reconcileSettlement(
  rows: readonly ParsedSettlementRow[],
  paymentsByReference: ReadonlyMap<string, ReconcilePaymentSnapshot>,
  unknownPaymentsForBillerAndDate: readonly ReconcileUnknownPayment[],
): ReconcileSettlementOutcome {
  const billerResultActions: ReconcileBillerResultAction[] = [];
  const differences: ReconcileDifferenceRecord[] = [];
  const referencesInFile = new Set<string>();

  for (const row of rows) {
    referencesInFile.add(row.reference);

    const payment = paymentsByReference.get(row.reference);
    if (!payment) {
      differences.push({
        externalReference: row.reference,
        differenceType: 'UNKNOWN_REFERENCE',
        amount: row.amount,
        details: `Settlement reference ${row.reference} is unknown to PayLink`,
      });
      continue;
    }

    if (!row.amount.equals(payment.billAmount)) {
      differences.push({
        externalReference: row.reference,
        differenceType: 'AMOUNT_MISMATCH',
        amount: row.amount,
        details:
          `Settlement amount ${row.amount.toString()} differs from ` +
          `payment bill amount ${payment.billAmount.toString()}`,
      });
    }

    if (payment.status === 'UNKNOWN') {
      billerResultActions.push(
        row.status === 'PAID'
          ? {
              reference: row.reference,
              outcome: 'CONFIRMED',
              source: 'SETTLEMENT',
            }
          : {
              reference: row.reference,
              outcome: 'REFUSED',
              source: 'SETTLEMENT',
              reason: REFUSED_REASON,
            },
      );
    } else if (
      (row.status === 'PAID' && payment.status !== 'COMPLETED') ||
      (row.status === 'REFUSED' && payment.status === 'COMPLETED')
    ) {
      differences.push({
        externalReference: row.reference,
        differenceType: 'STATUS_MISMATCH',
        amount: row.amount,
        details:
          `Settlement status ${row.status} does not match ` +
          `payment status ${payment.status}`,
      });
    }
  }

  for (const unknown of unknownPaymentsForBillerAndDate) {
    if (!referencesInFile.has(unknown.reference)) {
      billerResultActions.push({
        reference: unknown.reference,
        outcome: 'REFUSED',
        source: 'SETTLEMENT',
        reason: MISSING_FROM_FILE_REASON,
      });
    }
  }

  return { billerResultActions, differences };
}

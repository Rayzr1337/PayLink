import type { Money } from '../../../shared/money';
import type { ParsedSettlementRow } from './settlement-csv.parser';
import {
  reconcileRow,
  refusedAction,
  type ReconcileBillerResultAction,
  type ReconcileDifferenceRecord,
  type ReconcilePaymentSnapshot,
} from './reconcile-row';

export type {
  ReconcileBillerResultAction,
  ReconcileDifferenceRecord,
  ReconcilePaymentSnapshot,
} from './reconcile-row';

export interface ReconcileUnknownPayment {
  readonly reference: string;
  readonly billAmount: Money;
}

export interface ReconcileSettlementOutcome {
  readonly billerResultActions: readonly ReconcileBillerResultAction[];
  readonly differences: readonly ReconcileDifferenceRecord[];
}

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
    const result = reconcileRow(row, paymentsByReference.get(row.reference));
    differences.push(...result.differences);
    if (result.billerResultAction) {
      billerResultActions.push(result.billerResultAction);
    }
  }

  for (const unknown of unknownPaymentsForBillerAndDate) {
    if (!referencesInFile.has(unknown.reference)) {
      billerResultActions.push(
        refusedAction(unknown.reference, MISSING_FROM_FILE_REASON),
      );
    }
  }

  return { billerResultActions, differences };
}

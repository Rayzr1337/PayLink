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

export function reconcileSettlement(
  _rows: readonly ParsedSettlementRow[],
  _paymentsByReference: ReadonlyMap<string, ReconcilePaymentSnapshot>,
  _unknownPaymentsForBillerAndDate: readonly ReconcileUnknownPayment[],
): ReconcileSettlementOutcome {
  throw new Error('not implemented');
}

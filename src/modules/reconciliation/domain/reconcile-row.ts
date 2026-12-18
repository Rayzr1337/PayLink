import type { Money } from '../../../shared/money';
import type { ParsedSettlementRow } from './settlement-csv.parser';

export interface ReconcilePaymentSnapshot {
  readonly reference: string;
  readonly billerCode: string;
  readonly billAmount: Money;
  readonly status: string;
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

export interface RowReconciliation {
  readonly differences: readonly ReconcileDifferenceRecord[];
  readonly billerResultAction?: ReconcileBillerResultAction;
}

const REFUSED_IN_FILE_REASON = 'Settlement file marks payment as refused';

export function reconcileRow(
  row: ParsedSettlementRow,
  payment: ReconcilePaymentSnapshot | undefined,
): RowReconciliation {
  if (!payment) {
    return {
      differences: [
        buildDifference(
          row.reference,
          'UNKNOWN_REFERENCE',
          row.amount,
          `Settlement reference ${row.reference} is unknown to PayLink`,
        ),
      ],
    };
  }

  const differences: ReconcileDifferenceRecord[] = amountDifferences(
    row,
    payment,
  );

  if (payment.status === 'UNKNOWN') {
    return {
      differences,
      billerResultAction:
        row.status === 'PAID'
          ? confirmedAction(row.reference)
          : refusedAction(row.reference, REFUSED_IN_FILE_REASON),
    };
  }

  if (isPaidSettlementForFailedPayment(row, payment)) {
    differences.push(statusMismatchDifference(row, payment.status));
    return { differences };
  }

  if (isStatusMismatch(row.status, payment.status)) {
    differences.push(statusMismatchDifference(row, payment.status));
  }

  return { differences };
}

export function refusedAction(
  reference: string,
  reason: string,
): ReconcileBillerResultAction {
  return { reference, outcome: 'REFUSED', source: 'SETTLEMENT', reason };
}

function confirmedAction(reference: string): ReconcileBillerResultAction {
  return { reference, outcome: 'CONFIRMED', source: 'SETTLEMENT' };
}

function isPaidSettlementForFailedPayment(
  row: ParsedSettlementRow,
  payment: ReconcilePaymentSnapshot,
): boolean {
  return row.status === 'PAID' && payment.status === 'FAILED';
}

function isStatusMismatch(
  rowStatus: ParsedSettlementRow['status'],
  paymentStatus: string,
): boolean {
  return (
    (rowStatus === 'PAID' && paymentStatus !== 'COMPLETED') ||
    (rowStatus === 'REFUSED' && paymentStatus === 'COMPLETED')
  );
}

function amountDifferences(
  row: ParsedSettlementRow,
  payment: ReconcilePaymentSnapshot,
): ReconcileDifferenceRecord[] {
  if (row.amount.equals(payment.billAmount)) {
    return [];
  }

  return [
    buildDifference(
      row.reference,
      'AMOUNT_MISMATCH',
      row.amount,
      `Settlement amount ${row.amount.toString()} differs from ` +
        `payment bill amount ${payment.billAmount.toString()}`,
    ),
  ];
}

function statusMismatchDifference(
  row: ParsedSettlementRow,
  paymentStatus: string,
): ReconcileDifferenceRecord {
  return buildDifference(
    row.reference,
    'STATUS_MISMATCH',
    row.amount,
    `Settlement status ${row.status} does not match ` +
      `payment status ${paymentStatus}`,
  );
}

function buildDifference(
  externalReference: string,
  differenceType: string,
  amount: Money,
  details: string,
): ReconcileDifferenceRecord {
  return { externalReference, differenceType, amount, details };
}

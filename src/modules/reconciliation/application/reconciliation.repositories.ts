import type { Money } from '../../../shared/money';

export interface SettlementRecordEntity {
  readonly settlementRecordId: string;
  readonly billerId: string;
  readonly reportId: string;
  readonly paymentId: string | null;
  readonly externalReference: string;
  readonly amount: Money;
  readonly settledAtUtc: Date;
}

export interface ReconciliationReportEntity {
  readonly reportId: string;
  readonly billerId: string;
  readonly reportDateUtc: Date;
  readonly createdAtUtc: Date;
}

export interface ReconciliationDifferenceEntity {
  readonly differenceId: string;
  readonly reportId: string;
  readonly settlementRecordId: string | null;
  readonly paymentId: string | null;
  readonly differenceType: string;
  readonly amount: Money;
  readonly details: string;
}

export interface SettlementRecordRepository {
  createMany(
    records: ReadonlyArray<Omit<SettlementRecordEntity, 'settlementRecordId'>>,
  ): Promise<SettlementRecordEntity[]>;
  findByReportId(reportId: string): Promise<SettlementRecordEntity[]>;
}

export interface ReconciliationReportRepository {
  create(input: {
    billerId: string;
    reportDateUtc: Date;
    createdAtUtc: Date;
  }): Promise<ReconciliationReportEntity>;
  findById(reportId: string): Promise<ReconciliationReportEntity | null>;
}

export interface ReconciliationDifferenceRepository {
  createMany(
    differences: ReadonlyArray<
      Omit<ReconciliationDifferenceEntity, 'differenceId'>
    >,
  ): Promise<ReconciliationDifferenceEntity[]>;
  findByReportId(reportId: string): Promise<ReconciliationDifferenceEntity[]>;
}

export const SETTLEMENT_RECORD_REPOSITORY = Symbol(
  'SETTLEMENT_RECORD_REPOSITORY',
);
export const RECONCILIATION_REPORT_REPOSITORY = Symbol(
  'RECONCILIATION_REPORT_REPOSITORY',
);
export const RECONCILIATION_DIFFERENCE_REPOSITORY = Symbol(
  'RECONCILIATION_DIFFERENCE_REPOSITORY',
);

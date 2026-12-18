import type {
  ReconciliationDifferenceEntity,
  ReconciliationDifferenceRepository,
  ReconciliationReportEntity,
  ReconciliationReportRepository,
  SettlementRecordEntity,
  SettlementRecordRepository,
} from '../application/reconciliation.repositories';

export class InMemorySettlementRecordRepository
  implements SettlementRecordRepository
{
  private readonly records: SettlementRecordEntity[] = [];
  private sequence = 0;

  async createMany(
    records: ReadonlyArray<Omit<SettlementRecordEntity, 'settlementRecordId'>>,
  ): Promise<SettlementRecordEntity[]> {
    const created = records.map((record) => {
      this.sequence += 1;
      const entity: SettlementRecordEntity = {
        ...record,
        settlementRecordId: `settlement-record-${this.sequence}`,
        settledAtUtc: new Date(record.settledAtUtc.getTime()),
      };
      this.records.push(entity);
      return entity;
    });
    return created.map((item) => ({ ...item }));
  }

  async findByReportId(reportId: string): Promise<SettlementRecordEntity[]> {
    return this.records
      .filter((record) => record.reportId === reportId)
      .map((record) => ({ ...record }));
  }

  get all(): SettlementRecordEntity[] {
    return this.records.map((record) => ({ ...record }));
  }
}

export class InMemoryReconciliationReportRepository
  implements ReconciliationReportRepository
{
  private readonly reports = new Map<string, ReconciliationReportEntity>();
  private sequence = 0;

  async create(input: {
    billerId: string;
    reportDateUtc: Date;
    createdAtUtc: Date;
  }): Promise<ReconciliationReportEntity> {
    this.sequence += 1;
    const entity: ReconciliationReportEntity = {
      reportId: `report-${this.sequence}`,
      billerId: input.billerId,
      reportDateUtc: new Date(input.reportDateUtc.getTime()),
      createdAtUtc: new Date(input.createdAtUtc.getTime()),
    };
    this.reports.set(entity.reportId, entity);
    return { ...entity };
  }

  async findById(
    reportId: string,
  ): Promise<ReconciliationReportEntity | null> {
    const found = this.reports.get(reportId);
    return found ? { ...found } : null;
  }

  get all(): ReconciliationReportEntity[] {
    return Array.from(this.reports.values(), (report) => ({ ...report }));
  }
}

export class InMemoryReconciliationDifferenceRepository
  implements ReconciliationDifferenceRepository
{
  private readonly differences: ReconciliationDifferenceEntity[] = [];
  private sequence = 0;

  async createMany(
    differences: ReadonlyArray<
      Omit<ReconciliationDifferenceEntity, 'differenceId'>
    >,
  ): Promise<ReconciliationDifferenceEntity[]> {
    const created = differences.map((diff) => {
      this.sequence += 1;
      const entity: ReconciliationDifferenceEntity = {
        ...diff,
        differenceId: `difference-${this.sequence}`,
      };
      this.differences.push(entity);
      return entity;
    });
    return created.map((item) => ({ ...item }));
  }

  async findByReportId(
    reportId: string,
  ): Promise<ReconciliationDifferenceEntity[]> {
    return this.differences
      .filter((diff) => diff.reportId === reportId)
      .map((diff) => ({ ...diff }));
  }

  get all(): ReconciliationDifferenceEntity[] {
    return this.differences.map((diff) => ({ ...diff }));
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { type ClockPort } from '../../../shared/clock';
import { type EventBusPort } from '../../../shared/event-bus';
import { NotFoundError } from '../../../shared/errors';
import type { SettlementFileReceived } from '../../../shared/events';
import {
  AUDIT_PORT,
  BILLER_LOOKUP_PORT,
  CLOCK_PORT,
  EVENT_BUS_PORT,
  PAYMENT_RESULT_PORT,
  type AuditPort,
  type BillerLookupPort,
  type PaymentResultPort,
} from '../../../shared/ports';
import {
  reconcileSettlement,
  type ReconcileBillerResultAction,
  type ReconcileDifferenceRecord,
  type ReconcilePaymentSnapshot,
} from '../domain/reconcile-settlement';
import {
  parseSettlementCsv,
  type ParsedSettlementRow,
} from '../domain/settlement-csv.parser';
import {
  PAYMENT_LOOKUP_PORT,
  type PaymentLookupPort,
} from './payment-lookup.port';
import {
  RECONCILIATION_DIFFERENCE_REPOSITORY,
  RECONCILIATION_REPORT_REPOSITORY,
  SETTLEMENT_RECORD_REPOSITORY,
  type ReconciliationDifferenceEntity,
  type ReconciliationDifferenceRepository,
  type ReconciliationReportEntity,
  type ReconciliationReportRepository,
  type SettlementRecordEntity,
  type SettlementRecordRepository,
} from './reconciliation.repositories';

export interface ProcessSettlementFileInput {
  readonly billerCode: string;
  readonly date: string;
  readonly csv: string;
  readonly actorId: string;
}

export interface ReconciliationReportResult extends ReconciliationReportEntity {
  readonly records: readonly SettlementRecordEntity[];
  readonly differences: readonly ReconciliationDifferenceEntity[];
}

@Injectable()
export class ReconciliationService {
  constructor(
    @Inject(SETTLEMENT_RECORD_REPOSITORY)
    private readonly settlementRecordRepo: SettlementRecordRepository,
    @Inject(RECONCILIATION_REPORT_REPOSITORY)
    private readonly reportRepo: ReconciliationReportRepository,
    @Inject(RECONCILIATION_DIFFERENCE_REPOSITORY)
    private readonly differenceRepo: ReconciliationDifferenceRepository,
    @Inject(BILLER_LOOKUP_PORT)
    private readonly billerLookup: BillerLookupPort,
    @Inject(PAYMENT_LOOKUP_PORT)
    private readonly paymentLookup: PaymentLookupPort,
    @Inject(PAYMENT_RESULT_PORT)
    private readonly paymentResult: PaymentResultPort,
    @Inject(AUDIT_PORT)
    private readonly auditPort: AuditPort,
    @Inject(EVENT_BUS_PORT)
    private readonly eventBus: EventBusPort,
    @Inject(CLOCK_PORT)
    private readonly clock: ClockPort,
  ) {}

  async processSettlementFile(
    input: ProcessSettlementFileInput,
  ): Promise<ReconciliationReportResult> {
    const rows = parseSettlementCsv(input.csv);
    const billerId = await this.billerLookup.findIdByCode(input.billerCode);
    const paymentsByReference = await this.loadPaymentsByReference(rows);
    const unknownPayments =
      await this.paymentLookup.listUnknownByBillerAndDate(
        input.billerCode,
        input.date,
      );
    const outcome = reconcileSettlement(
      rows,
      paymentsByReference,
      unknownPayments,
    );

    const now = this.clock.now();
    const report = await this.createReport(input, billerId, now);
    const records = await this.storeSettlementRecords(
      billerId,
      report,
      rows,
    );
    const differences = await this.storeDifferences(
      report,
      records,
      outcome.differences,
    );

    await this.applyBillerResults(outcome.billerResultActions);
    await this.recordAudit(input, report, records, differences, now);
    await this.publishSettlementFileReceived(input, report, now);

    return { ...report, records, differences };
  }

  async getReport(reportId: string): Promise<ReconciliationReportResult> {
    const report = await this.reportRepo.findById(reportId);
    if (!report) {
      throw new NotFoundError(`Reconciliation report not found: ${reportId}`);
    }

    const [records, differences] = await Promise.all([
      this.settlementRecordRepo.findByReportId(reportId),
      this.differenceRepo.findByReportId(reportId),
    ]);

    return { ...report, records, differences };
  }

  private async loadPaymentsByReference(
    rows: readonly ParsedSettlementRow[],
  ): Promise<Map<string, ReconcilePaymentSnapshot>> {
    const payments = new Map<string, ReconcilePaymentSnapshot>();
    for (const row of rows) {
      if (payments.has(row.reference)) {
        continue;
      }
      const payment = await this.paymentLookup.findByReference(row.reference);
      if (payment) {
        payments.set(row.reference, payment);
      }
    }
    return payments;
  }

  private createReport(
    input: ProcessSettlementFileInput,
    billerId: string,
    now: Date,
  ): Promise<ReconciliationReportEntity> {
    return this.reportRepo.create({
      billerId,
      reportDateUtc: new Date(input.date),
      createdAtUtc: now,
    });
  }

  private storeSettlementRecords(
    billerId: string,
    report: ReconciliationReportEntity,
    rows: readonly ParsedSettlementRow[],
  ): Promise<SettlementRecordEntity[]> {
    return this.settlementRecordRepo.createMany(
      rows.map((row) => ({
        billerId,
        reportId: report.reportId,
        paymentId: null,
        externalReference: row.reference,
        amount: row.amount,
        settledAtUtc: row.paidAt,
      })),
    );
  }

  private storeDifferences(
    report: ReconciliationReportEntity,
    records: readonly SettlementRecordEntity[],
    differences: readonly ReconcileDifferenceRecord[],
  ): Promise<ReconciliationDifferenceEntity[]> {
    const recordsByReference = new Map(
      records.map((record) => [record.externalReference, record]),
    );

    return this.differenceRepo.createMany(
      differences.map((difference) => ({
        reportId: report.reportId,
        settlementRecordId:
          recordsByReference.get(difference.externalReference)
            ?.settlementRecordId ?? null,
        paymentId: null,
        differenceType: difference.differenceType,
        amount: difference.amount,
        details: difference.details,
      })),
    );
  }

  private async applyBillerResults(
    actions: readonly ReconcileBillerResultAction[],
  ): Promise<void> {
    for (const action of actions) {
      await this.paymentResult.applyBillerResult({
        reference: action.reference,
        outcome: action.outcome,
        source: action.source,
        reason: action.reason,
      });
    }
  }

  private recordAudit(
    input: ProcessSettlementFileInput,
    report: ReconciliationReportEntity,
    records: readonly SettlementRecordEntity[],
    differences: readonly ReconciliationDifferenceEntity[],
    now: Date,
  ): Promise<void> {
    return this.auditPort.record({
      actor: input.actorId,
      action: 'PROCESS_SETTLEMENT_FILE',
      entityType: 'ReconciliationReport',
      entityId: report.reportId,
      reason: `Processed settlement file for ${input.billerCode} on ${input.date}`,
      at: now,
      details: {
        billerCode: input.billerCode,
        date: input.date,
        recordCount: records.length,
        differenceCount: differences.length,
      },
    });
  }

  private publishSettlementFileReceived(
    input: ProcessSettlementFileInput,
    report: ReconciliationReportEntity,
    now: Date,
  ): Promise<void> {
    const event: SettlementFileReceived = {
      type: 'SettlementFileReceived',
      settlementId: report.reportId,
      billerCode: input.billerCode,
      date: input.date,
      occurredAt: now.toISOString(),
    };
    return this.eventBus.publish(event);
  }
}

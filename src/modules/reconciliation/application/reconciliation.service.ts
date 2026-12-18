import { Inject, Injectable } from '@nestjs/common';
import { type ClockPort } from '../../../shared/clock';
import { type EventBusPort } from '../../../shared/event-bus';
import {
  AUDIT_PORT,
  CLOCK_PORT,
  EVENT_BUS_PORT,
  PAYMENT_RESULT_PORT,
  type AuditPort,
  type PaymentResultPort,
} from '../../../shared/ports';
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
    _input: ProcessSettlementFileInput,
  ): Promise<ReconciliationReportResult> {
    throw new Error('not implemented');
  }
}

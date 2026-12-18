import { DomainError } from '../../../shared/errors';
import { InProcessEventBus } from '../../../shared/event-bus';
import type { SettlementFileReceived } from '../../../shared/events';
import { Money } from '../../../shared/money';
import { FixedClock } from '../../../shared/testing/fixed-clock';
import { InMemoryAudit } from '../../../shared/testing/in-memory-audit';
import { InMemoryPaymentLookup } from '../testing/in-memory-payment-lookup';
import { InMemoryPaymentResult } from '../testing/in-memory-payment-result';
import {
  InMemoryReconciliationDifferenceRepository,
  InMemoryReconciliationReportRepository,
  InMemorySettlementRecordRepository,
} from '../testing/in-memory-reconciliation.repositories';
import { ReconciliationService } from './reconciliation.service';

describe('ReconciliationService', () => {
  const actorId = '00000000-0000-4000-8000-000000000002';
  const billerId = '00000000-0000-4000-8000-000000000021';
  const date = '2026-12-18';
  const now = new Date('2026-12-18T23:00:00.000Z');

  function createHarness(
    payments: ConstructorParameters<typeof InMemoryPaymentLookup>[0] = [],
  ) {
    const settlementRecords = new InMemorySettlementRecordRepository();
    const reportRepo = new InMemoryReconciliationReportRepository();
    const differenceRepo = new InMemoryReconciliationDifferenceRepository();
    const billerLookup = {
      findIdByCode: jest.fn().mockResolvedValue(billerId),
    };
    const paymentLookup = new InMemoryPaymentLookup(payments);
    const paymentResult = new InMemoryPaymentResult();
    const audit = new InMemoryAudit();
    const eventBus = new InProcessEventBus();
    const clock = new FixedClock(now);

    const service = new ReconciliationService(
      settlementRecords,
      reportRepo,
      differenceRepo,
      billerLookup,
      paymentLookup,
      paymentResult,
      audit,
      eventBus,
      clock,
    );

    return {
      service,
      settlementRecords,
      reportRepo,
      differenceRepo,
      billerLookup,
      paymentLookup,
      paymentResult,
      audit,
      eventBus,
      clock,
    };
  }

  it('matches PAID + COMPLETED, stores records/report, records audit once, and publishes SettlementFileReceived after storing records', async () => {
    const harness = createHarness([
      {
        reference: 'PL-20261218-00000001',
        billerCode: 'ELECTROCO',
        billAmount: Money.of('100.00'),
        status: 'COMPLETED',
        date,
      },
    ]);

    let recordsCountWhenPublished = 0;
    const publishedEvents: SettlementFileReceived[] = [];
    harness.eventBus.subscribe<SettlementFileReceived>(
      'SettlementFileReceived',
      async (event) => {
        recordsCountWhenPublished = harness.settlementRecords.all.length;
        publishedEvents.push(event);
      },
    );

    const csv = [
      'reference,billerCode,amount,status,paidAt',
      'PL-20261218-00000001,ELECTROCO,100.00,PAID,2026-12-18T10:00:00.000Z',
    ].join('\n');

    const report = await harness.service.processSettlementFile({
      billerCode: 'ELECTROCO',
      date,
      csv,
      actorId,
    });

    expect(report.differences).toHaveLength(0);
    expect(report.records).toHaveLength(1);
    expect(report.billerId).toBe(billerId);
    expect(report.records[0].billerId).toBe(billerId);
    expect(harness.billerLookup.findIdByCode).toHaveBeenCalledWith(
      'ELECTROCO',
    );
    expect(harness.paymentResult.calls).toHaveLength(0);
    expect(harness.audit.entries).toHaveLength(1);
    expect(harness.audit.entries[0]).toMatchObject({
      actor: actorId,
      entityType: 'ReconciliationReport',
      entityId: report.reportId,
    });
    expect(harness.audit.entries[0].reason.length).toBeGreaterThan(0);

    expect(publishedEvents).toHaveLength(1);
    expect(publishedEvents[0]).toEqual({
      type: 'SettlementFileReceived',
      settlementId: report.reportId,
      billerCode: 'ELECTROCO',
      date,
      occurredAt: now.toISOString(),
    });
    expect(recordsCountWhenPublished).toBe(1);
  });

  describe('Hard Case 7: settlement PAID but payment FAILED', () => {
    it('persists a ReconciliationDifference and NEVER calls applyBillerResult', async () => {
      const harness = createHarness([
        {
          reference: 'PL-20261218-00000007',
          billerCode: 'ELECTROCO',
          billAmount: Money.of('150.00'),
          status: 'FAILED',
          date,
        },
      ]);

      const csv = [
        'reference,billerCode,amount,status,paidAt',
        'PL-20261218-00000007,ELECTROCO,150.00,PAID,2026-12-18T10:00:00.000Z',
      ].join('\n');

      const report = await harness.service.processSettlementFile({
        billerCode: 'ELECTROCO',
        date,
        csv,
        actorId,
      });

      expect(harness.paymentResult.calls).toHaveLength(0);
      expect(report.differences).toHaveLength(1);
      expect(report.differences[0].amount).toEqual(Money.of('150.00'));
      expect(report.differences[0].details.length).toBeGreaterThan(0);
      expect(harness.differenceRepo.all).toHaveLength(1);
    });
  });

  it('resolves UNKNOWN payments (PAID -> CONFIRMED, REFUSED -> REFUSED, absent -> REFUSED) via applyBillerResult with source SETTLEMENT', async () => {
    const harness = createHarness([
      {
        reference: 'PL-20261218-00000010',
        billerCode: 'ELECTROCO',
        billAmount: Money.of('100.00'),
        status: 'UNKNOWN',
        date,
      },
      {
        reference: 'PL-20261218-00000011',
        billerCode: 'ELECTROCO',
        billAmount: Money.of('60.00'),
        status: 'UNKNOWN',
        date,
      },
      {
        reference: 'PL-20261218-00000012',
        billerCode: 'ELECTROCO',
        billAmount: Money.of('80.00'),
        status: 'UNKNOWN',
        date,
      },
    ]);

    const csv = [
      'reference,billerCode,amount,status,paidAt',
      'PL-20261218-00000010,ELECTROCO,100.00,PAID,2026-12-18T10:00:00.000Z',
      'PL-20261218-00000011,ELECTROCO,60.00,REFUSED,2026-12-18T10:05:00.000Z',
    ].join('\n');

    const report = await harness.service.processSettlementFile({
      billerCode: 'ELECTROCO',
      date,
      csv,
      actorId,
    });

    expect(report.differences).toHaveLength(0);
    expect(harness.paymentResult.calls).toEqual([
      {
        reference: 'PL-20261218-00000010',
        outcome: 'CONFIRMED',
        source: 'SETTLEMENT',
      },
      {
        reference: 'PL-20261218-00000011',
        outcome: 'REFUSED',
        source: 'SETTLEMENT',
        reason: expect.any(String),
      },
      {
        reference: 'PL-20261218-00000012',
        outcome: 'REFUSED',
        source: 'SETTLEMENT',
        reason: expect.any(String),
      },
    ]);
  });

  it('records one difference per problem for amount mismatch and unknown reference', async () => {
    const harness = createHarness([
      {
        reference: 'PL-20261218-00000020',
        billerCode: 'ELECTROCO',
        billAmount: Money.of('100.00'),
        status: 'COMPLETED',
        date,
      },
    ]);

    const csv = [
      'reference,billerCode,amount,status,paidAt',
      'PL-20261218-00000020,ELECTROCO,102.50,PAID,2026-12-18T10:00:00.000Z',
      'PL-20261218-99999999,ELECTROCO,40.00,PAID,2026-12-18T10:01:00.000Z',
    ].join('\n');

    const report = await harness.service.processSettlementFile({
      billerCode: 'ELECTROCO',
      date,
      csv,
      actorId,
    });

    expect(report.differences).toHaveLength(2);
    expect(harness.paymentResult.calls).toHaveLength(0);
  });

  it('rejects malformed CSV with a DomainError and leaves repositories, audit, and event bus untouched', async () => {
    const harness = createHarness();
    const published: SettlementFileReceived[] = [];
    harness.eventBus.subscribe<SettlementFileReceived>(
      'SettlementFileReceived',
      async (event) => {
        published.push(event);
      },
    );

    await expect(
      harness.service.processSettlementFile({
        billerCode: 'ELECTROCO',
        date,
        csv: 'bad,header\n1,2',
        actorId,
      }),
    ).rejects.toThrow(DomainError);

    expect(harness.settlementRecords.all).toHaveLength(0);
    expect(harness.reportRepo.all).toHaveLength(0);
    expect(harness.differenceRepo.all).toHaveLength(0);
    expect(harness.audit.entries).toHaveLength(0);
    expect(published).toHaveLength(0);
  });
});

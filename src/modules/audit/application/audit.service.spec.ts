import type { ClockPort } from '../../../shared/clock';
import { FixedClock } from '../../../shared/testing/fixed-clock';
import { AuditQueryService } from './audit-query.service';
import { AuditService } from './audit.service';
import type {
  AuditRepository,
  StoredAuditRecord,
} from './ports/audit-repository.port';

class FakeAuditRepository implements AuditRepository {
  readonly stored: StoredAuditRecord[] = [];

  async append(record: StoredAuditRecord): Promise<StoredAuditRecord> {
    const stored = {
      ...record,
      auditLogId: `audit-${this.stored.length + 1}`,
      whenUtc: new Date(record.whenUtc.getTime()),
      details: record.details ? { ...record.details } : undefined,
    };
    this.stored.push(stored);
    return { ...stored, whenUtc: new Date(stored.whenUtc.getTime()) };
  }

  async findByEntity(
    entityType: string,
    entityId: string,
  ): Promise<StoredAuditRecord[]> {
    return this.stored.filter(
      (entry) =>
        entry.entityType === entityType && entry.entityId === entityId,
    );
  }

  async findByLedgerEntry(
    ledgerEntryId: string,
  ): Promise<StoredAuditRecord[]> {
    return this.stored.filter(
      (entry) => entry.ledgerEntryId === ledgerEntryId,
    );
  }
}

function fixedClock(at: Date): ClockPort {
  return new FixedClock(at);
}

describe('AuditService', () => {
  const at = new Date('2026-12-18T10:15:30.000Z');
  let repository: FakeAuditRepository;
  let service: AuditService;

  beforeEach(() => {
    repository = new FakeAuditRepository();
    service = new AuditService(repository, fixedClock(at));
  });

  it('records actor, action, entity, reason, UTC timestamp and details', async () => {
    await service.record({
      actor: 'admin-1',
      action: 'VERIFY_CUSTOMER',
      entityType: 'USER',
      entityId: 'user-1',
      reason: 'Approved documents',
      details: { from: 'BASIC', to: 'VERIFIED' },
    });

    expect(repository.stored).toHaveLength(1);
    expect(repository.stored[0]).toMatchObject({
      actorUserId: 'admin-1',
      what: 'VERIFY_CUSTOMER',
      entityType: 'USER',
      entityId: 'user-1',
      why: 'Approved documents',
      details: { from: 'BASIC', to: 'VERIFIED' },
    });
    expect(repository.stored[0].whenUtc.toISOString()).toBe(
      '2026-12-18T10:15:30.000Z',
    );
  });

  it('uses the supplied UTC timestamp when provided', async () => {
    const supplied = new Date('2026-12-18T08:00:00.000Z');

    await service.record({
      actor: 'admin-1',
      action: 'VERIFY_CUSTOMER',
      entityType: 'USER',
      entityId: 'user-1',
      reason: 'Approved documents',
      at: supplied,
    });

    expect(repository.stored[0].whenUtc.toISOString()).toBe(
      '2026-12-18T08:00:00.000Z',
    );
  });

  it.each([
    ['actor', { actor: ' ', action: 'A', entityType: 'E', entityId: '1', reason: 'R' }],
    ['action', { actor: 'U', action: '', entityType: 'E', entityId: '1', reason: 'R' }],
    ['entityType', { actor: 'U', action: 'A', entityType: '', entityId: '1', reason: 'R' }],
    ['entityId', { actor: 'U', action: 'A', entityType: 'E', entityId: ' ', reason: 'R' }],
    ['reason', { actor: 'U', action: 'A', entityType: 'E', entityId: '1', reason: '' }],
  ])('rejects an empty %s', async (_field, input) => {
    await expect(service.record(input)).rejects.toMatchObject({
      code: 'INVALID_AUDIT_RECORD',
    });
    expect(repository.stored).toHaveLength(0);
  });

  it('rejects an invalid timestamp', async () => {
    await expect(
      service.record({
        actor: 'U',
        action: 'A',
        entityType: 'E',
        entityId: '1',
        reason: 'R',
        at: new Date('invalid'),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_AUDIT_RECORD' });
  });

  it('propagates repository failures so callers can roll back', async () => {
    jest
      .spyOn(repository, 'append')
      .mockRejectedValue(new Error('audit database unavailable'));

    await expect(
      service.record({
        actor: 'U',
        action: 'A',
        entityType: 'E',
        entityId: '1',
        reason: 'R',
      }),
    ).rejects.toThrow('audit database unavailable');
  });
});

describe('AuditQueryService', () => {
  it('returns audit entries with string timestamps for an entity', async () => {
    const repository = new FakeAuditRepository();
    const at = new Date('2026-12-18T10:00:00.000Z');
    const service = new AuditService(repository, fixedClock(at));
    await service.record({
      actor: 'U1',
      action: 'HOLD_FUNDS',
      entityType: 'Payment',
      entityId: 'payment-1',
      reason: 'Payment initiated',
      details: { ledgerEntryId: 'ledger-1', ledgerType: 'HOLD' },
    });
    await service.record({
      actor: 'U1',
      action: 'CHARGE_PAYMENT',
      entityType: 'Payment',
      entityId: 'payment-1',
      reason: 'Biller confirmed',
    });
    await service.record({
      actor: 'U1',
      action: 'VERIFY_CUSTOMER',
      entityType: 'USER',
      entityId: 'user-1',
      reason: 'Other entity',
    });

    const query = new AuditQueryService(repository);
    const history = await query.findByEntity({
      entityType: 'Payment',
      entityId: 'payment-1',
    });

    expect(history).toEqual([
      {
        id: 'audit-1',
        actor: 'U1',
        action: 'HOLD_FUNDS',
        entityType: 'Payment',
        entityId: 'payment-1',
        reason: 'Payment initiated',
        details: { ledgerEntryId: 'ledger-1', ledgerType: 'HOLD' },
        at: '2026-12-18T10:00:00.000Z',
      },
      {
        id: 'audit-2',
        actor: 'U1',
        action: 'CHARGE_PAYMENT',
        entityType: 'Payment',
        entityId: 'payment-1',
        reason: 'Biller confirmed',
        at: '2026-12-18T10:00:00.000Z',
      },
    ]);
    expect(
      await query.findByEntity({ entityType: 'Payment', entityId: 'missing' }),
    ).toEqual([]);
  });
});

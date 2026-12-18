import type { AuditQueryPort } from '../ports';
import { InMemoryAudit } from './in-memory-audit';

describe('InMemoryAudit', () => {
  it('finds audit entries for an entity ordered by record time', async () => {
    const audit = new InMemoryAudit();
    const at = new Date('2026-12-18T10:00:00.000Z');

    await audit.record({
      actor: 'system',
      action: 'PAYMENT_COMPLETED',
      entityType: 'Payment',
      entityId: 'payment-1',
      reason: 'completed',
      at,
      details: { ledgerEntryId: 'ledger-1', ledgerType: 'CHARGE' },
    });
    await audit.record({
      actor: 'system',
      action: 'DUPLICATE_RESULT_IGNORED',
      entityType: 'Payment',
      entityId: 'payment-2',
      reason: 'duplicate',
      at,
      details: { source: 'CALLBACK' },
    });
    await audit.record({
      actor: 'system',
      action: 'PAYMENT_AUDITED',
      entityType: 'Payment',
      entityId: 'payment-1',
      reason: 'reviewed',
      at,
      details: { reviewId: 'review-1' },
    });

    const query = audit as unknown as AuditQueryPort;
    const entries = await query.findByEntity({
      entityType: 'Payment',
      entityId: 'payment-1',
    });

    expect(entries.map((entry) => entry.action)).toEqual([
      'PAYMENT_COMPLETED',
      'PAYMENT_AUDITED',
    ]);
    expect(entries.map((entry) => entry.id)).toEqual([
      expect.any(String),
      expect.any(String),
    ]);
    expect(entries[0].id).not.toBe(entries[1].id);
    expect(entries[0]).toMatchObject({
      actor: 'system',
      action: 'PAYMENT_COMPLETED',
      entityType: 'Payment',
      entityId: 'payment-1',
      reason: 'completed',
      details: { ledgerEntryId: 'ledger-1', ledgerType: 'CHARGE' },
      at: '2026-12-18T10:00:00.000Z',
    });
    expect(
      await query.findByEntity({ entityType: 'Payment', entityId: 'missing' }),
    ).toEqual([]);
  });

  it('records a timestamp when an audit entry omits at', async () => {
    const audit = new InMemoryAudit();

    await audit.record({
      actor: 'system',
      action: 'DUPLICATE_RESULT_IGNORED',
      entityType: 'Payment',
      entityId: 'payment-1',
      reason: 'duplicate',
    });

    const query = audit as unknown as AuditQueryPort;
    const entries = await query.findByEntity({
      entityType: 'Payment',
      entityId: 'payment-1',
    });

    expect(entries).toHaveLength(1);
    expect(entries[0].at).toBe(new Date(entries[0].at).toISOString());
    expect(entries[0].details).toBeUndefined();
  });
});

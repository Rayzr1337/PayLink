import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';
import { AuditQueryService } from '../../src/modules/audit/application/audit-query.service';
import { AuditService } from '../../src/modules/audit/application/audit.service';
import { PrismaAuditRepository } from '../../src/modules/audit/infrastructure/prisma-audit.repository';
import { FixedClock } from '../../src/shared/testing/fixed-clock';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeDb = testDatabaseUrl ? describe : describe.skip;

describeDb('Audit module — PostgreSQL integration', () => {
  let prisma: PrismaClient;
  let repository: PrismaAuditRepository;
  let query: AuditQueryService;
  const actorId = '11111111-1111-4111-8111-111111111111';
  const when = new Date('2026-12-18T12:34:56.000Z');

  beforeAll(async () => {
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: testDatabaseUrl! }),
    });
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "AuditLog", "LedgerEntry", "Wallet", "User" CASCADE',
    );
    await prisma.user.create({
      data: {
        userId: actorId,
        name: 'Audit Actor',
        phone: '01000000000',
        role: 'ADMIN',
      },
    });
    repository = new PrismaAuditRepository(
      prisma as unknown as import('../../src/prisma/prisma.service').PrismaService,
    );
    query = new AuditQueryService(repository);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('stores actor, action, entity, reason, UTC timestamp and details', async () => {
    const service = new AuditService(repository, new FixedClock(when));

    await service.record({
      actor: actorId,
      action: 'VERIFY_CUSTOMER',
      entityType: 'USER',
      entityId: '22222222-2222-4222-8222-222222222222',
      reason: 'Documents checked',
      details: { previousLevel: 'BASIC', newLevel: 'VERIFIED' },
    });

    const rows = await prisma.auditLog.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorUserId: actorId,
      what: 'VERIFY_CUSTOMER',
      why: 'Documents checked',
      entityType: 'USER',
      entityId: '22222222-2222-4222-8222-222222222222',
      ledgerEntryId: null,
      details: { previousLevel: 'BASIC', newLevel: 'VERIFIED' },
    });
    expect(rows[0].whenUtc.toISOString()).toBe(when.toISOString());

    const history = await query.findByEntity({
      entityType: 'USER',
      entityId: '22222222-2222-4222-8222-222222222222',
    });
    expect(history).toEqual([
      {
        id: rows[0].auditLogId,
        actor: actorId,
        action: 'VERIFY_CUSTOMER',
        entityType: 'USER',
        entityId: '22222222-2222-4222-8222-222222222222',
        reason: 'Documents checked',
        details: { previousLevel: 'BASIC', newLevel: 'VERIFIED' },
        at: when.toISOString(),
      },
    ]);
  });

  it('rejects the write when the actor does not exist (database failure handling)', async () => {
    const service = new AuditService(repository, new FixedClock(when));

    await expect(
      service.record({
        actor: '99999999-9999-4999-8999-999999999999',
        action: 'TOP_UP_WALLET',
        entityType: 'Wallet',
        entityId: 'wallet-1',
        reason: 'Top up',
      }),
    ).rejects.toThrow();

    await expect(prisma.auditLog.count()).resolves.toBe(0);
  });

  it('queries payment audit history in chronological order', async () => {
    let tick = 0;
    const service = new AuditService(repository, {
      now: () => new Date(when.getTime() + tick++ * 1000),
    });

    await service.record({
      actor: actorId,
      action: 'HOLD_FUNDS',
      entityType: 'Payment',
      entityId: 'payment-1',
      reason: 'Payment initiated',
    });
    await service.record({
      actor: actorId,
      action: 'CHARGE_PAYMENT',
      entityType: 'Payment',
      entityId: 'payment-1',
      reason: 'Biller confirmed',
    });

    const history = await query.findByEntity({
      entityType: 'Payment',
      entityId: 'payment-1',
    });
    expect(history.map((entry) => entry.action)).toEqual([
      'HOLD_FUNDS',
      'CHARGE_PAYMENT',
    ]);
  });

  it('does not expose update or delete operations on the audit repository', () => {
    expect('update' in repository).toBe(false);
    expect('delete' in repository).toBe(false);
  });
});

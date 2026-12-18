import type { AuditPort, LedgerQueryPort } from '../../src/shared/ports';
import {
  ForbiddenError,
  IdempotencyConflictError,
  InsufficientFundsError,
} from '../../src/shared/errors';
import { Money } from '../../src/shared/money';
import { FixedClock } from '../../src/shared/testing/fixed-clock';
import { AuditQueryService } from '../../src/modules/audit/application/audit-query.service';
import { AuditService } from '../../src/modules/audit/application/audit.service';
import { PrismaAuditRepository } from '../../src/modules/audit/infrastructure/prisma-audit.repository';
import { PrismaTransactionRunner } from '../../src/modules/accounts-wallet/infrastructure/prisma-transaction.runner';
import { PrismaUserRepository } from '../../src/modules/accounts-wallet/infrastructure/prisma-user.repository';
import { PrismaWalletRepository } from '../../src/modules/accounts-wallet/infrastructure/prisma-wallet.repository';
import { WalletService } from '../../src/modules/accounts-wallet/application/wallet.service';
import type { PrismaService } from '../../src/prisma/prisma.service';
import {
  createPaymentFixture,
  createSystemUser,
  createTestPrisma,
  createUserWithWallet,
  resetDatabase,
  type TestUser,
} from './helpers';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeDb = testDatabaseUrl ? describe : describe.skip;

describeDb('Wallet ledger operations — PostgreSQL integration', () => {
  let prisma: PrismaService;
  let wallet: WalletService;
  let ledgerQuery: LedgerQueryPort;
  let auditQuery: AuditQueryService;
  let customer: TestUser;
  let otherCustomer: TestUser;
  let agent: TestUser;
  let support: TestUser;
  let system: TestUser;
  let topUpSequence = 0;

  beforeEach(async () => {
    prisma = createTestPrisma();
    await prisma.$connect();
    await resetDatabase(prisma);
    topUpSequence = 0;

    system = await createSystemUser(prisma);
    customer = await createUserWithWallet(prisma, { name: 'Customer' });
    otherCustomer = await createUserWithWallet(prisma, { name: 'Other Customer' });
    agent = await createUserWithWallet(prisma, { role: 'AGENT' });
    support = await createUserWithWallet(prisma, { role: 'SUPPORT' });

    const auditRepository = new PrismaAuditRepository(prisma);
    const audit = new AuditService(auditRepository, new FixedClock());
    auditQuery = new AuditQueryService(auditRepository);
    const runner = new PrismaTransactionRunner(prisma);
    const users = new PrismaUserRepository(prisma);
    const wallets = new PrismaWalletRepository(prisma);
    ledgerQuery = wallets as unknown as LedgerQueryPort;
    wallet = new WalletService(users, wallets, runner, audit);
  });

  afterEach(async () => {
    await prisma.$disconnect();
  });

  async function topUpCustomer(
    amount: string,
    idempotencyKey?: string,
    userId = customer.userId,
    actorId = userId,
    source: 'CARD' | 'AGENT_CASH' = 'CARD',
  ): Promise<void> {
    topUpSequence += 1;
    await wallet.topUp({
      userId,
      amount: Money.of(amount),
      source,
      actorId,
      idempotencyKey: idempotencyKey ?? `topup-${topUpSequence}`,
    });
  }

  async function holdPayment(amount: string): Promise<string> {
    const paymentId = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount,
    });
    await wallet.hold({
      userId: customer.userId,
      paymentId,
      amount: Money.of(amount),
    });
    return paymentId;
  }

  it('calculates available balance from ledger entries', async () => {
    await topUpCustomer('100.00');
    await topUpCustomer('50.00');

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('150.00');
    expect(balances.held.toString()).toBe('0.00');
  });

  it('calculates held balance from ledger entries', async () => {
    await topUpCustomer('100.00');
    await createPaymentFixture(prisma, { userId: customer.userId, amount: '30.00' });
    const paymentId = await prisma.payment.findFirstOrThrow({
      where: { userId: customer.userId },
    });
    await wallet.hold({
      userId: customer.userId,
      paymentId: paymentId.paymentId,
      amount: Money.of('30.00'),
    });

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('70.00');
    expect(balances.held.toString()).toBe('30.00');
  });

  it('does not expose ledger update or delete operations', () => {
    const prototype = PrismaWalletRepository.prototype as unknown as Record<
      string,
      unknown
    >;
    expect(prototype.update).toBeUndefined();
    expect(prototype.delete).toBeUndefined();
    expect(prototype.updateLedgerEntry).toBeUndefined();
    expect(prototype.deleteLedgerEntry).toBeUndefined();
  });

  it('rejects a hold with insufficient funds without creating entries', async () => {
    await topUpCustomer('20.00');
    const paymentId = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '30.00',
    });

    await expect(
      wallet.hold({
        userId: customer.userId,
        paymentId,
        amount: Money.of('30.00'),
      }),
    ).rejects.toBeInstanceOf(InsufficientFundsError);

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('20.00');
    expect(balances.held.toString()).toBe('0.00');
    expect(await prisma.ledgerEntry.count()).toBe(1);
  });

  it('moves money from available to held on a successful hold and records audit', async () => {
    await topUpCustomer('100.00');
    const paymentId = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '30.00',
    });

    await wallet.hold({
      userId: customer.userId,
      paymentId,
      amount: Money.of('30.00'),
    });

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('70.00');
    expect(balances.held.toString()).toBe('30.00');
    const entries = await prisma.ledgerEntry.findMany({
      where: { paymentId },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].type).toBe('HOLD');
    expect(entries[0].amount.toString()).toBe('30');

    const audits = await auditQuery.findByEntity({
      entityType: 'Payment',
      entityId: paymentId,
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor: customer.userId,
      action: 'HOLD_FUNDS',
      entityType: 'Payment',
      entityId: paymentId,
      details: {
        ledgerEntryId: entries[0].ledgerEntryId,
        ledgerType: 'HOLD',
      },
    });
  });

  it('releases a hold back to available balance and ignores duplicate releases', async () => {
    await topUpCustomer('100.00');
    const paymentId = await holdPayment('30.00');

    await wallet.releaseHold(paymentId);
    await wallet.releaseHold(paymentId);

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('100.00');
    expect(balances.held.toString()).toBe('0.00');
    const entries = await prisma.ledgerEntry.findMany({ where: { paymentId } });
    expect(entries.map((entry) => entry.type).sort()).toEqual([
      'HOLD',
      'HOLD_RELEASE',
    ]);
  });

  it('charges held funds and ignores duplicate charges', async () => {
    await topUpCustomer('100.00');
    const paymentId = await holdPayment('30.00');

    await wallet.charge(paymentId);
    await wallet.charge(paymentId);

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('70.00');
    expect(balances.held.toString()).toBe('0.00');
    const entries = await prisma.ledgerEntry.findMany({ where: { paymentId } });
    expect(entries.map((entry) => entry.type).sort()).toEqual([
      'CHARGE',
      'HOLD',
    ]);
  });

  it('refuses to release or charge a hold twice in conflicting ways', async () => {
    await topUpCustomer('100.00');
    const chargedPayment = await holdPayment('30.00');
    await wallet.charge(chargedPayment);
    await expect(wallet.releaseHold(chargedPayment)).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    });

    const releasedPayment = await holdPayment('20.00');
    await wallet.releaseHold(releasedPayment);
    await expect(wallet.charge(releasedPayment)).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    });
  });

  it('credits fee income to the system wallet once per payment', async () => {
    await topUpCustomer('100.00');
    const paymentId = await holdPayment('30.00');
    await wallet.charge(paymentId);

    await wallet.creditFeeIncome(paymentId, Money.of('2.50'));
    await wallet.creditFeeIncome(paymentId, Money.of('2.50'));

    const balances = await wallet.getBalances(system.userId);
    expect(balances.available.toString()).toBe('2.50');
    const entries = await prisma.ledgerEntry.findMany({
      where: { paymentId, type: 'FEE_INCOME' },
    });
    expect(entries).toHaveLength(1);
  });

  it('credits agent commission once per payment, including zero commission', async () => {
    await topUpCustomer('100.00');
    const paymentId = await holdPayment('30.00');
    await wallet.charge(paymentId);

    await wallet.creditCommission({
      agentUserId: agent.userId,
      paymentId,
      amount: Money.of('1.00'),
    });
    await wallet.creditCommission({
      agentUserId: agent.userId,
      paymentId,
      amount: Money.of('1.00'),
    });

    let balances = await wallet.getBalances(agent.userId);
    expect(balances.available.toString()).toBe('1.00');
    const entries = await prisma.ledgerEntry.findMany({
      where: { paymentId, type: 'COMMISSION' },
    });
    expect(entries).toHaveLength(1);

    const zeroPayment = await holdPayment('10.00');
    await wallet.charge(zeroPayment);
    await wallet.creditCommission({
      agentUserId: agent.userId,
      paymentId: zeroPayment,
      amount: Money.of('0.00'),
    });
    balances = await wallet.getBalances(agent.userId);
    expect(balances.available.toString()).toBe('1.00');
  });

  it('refunds a charged payment once and records actor and reason', async () => {
    await topUpCustomer('100.00');
    const paymentId = await holdPayment('30.00');
    await wallet.charge(paymentId);

    await wallet.refund({
      paymentId,
      amount: Money.of('30.00'),
      approvedBy: support.userId,
      reason: 'Customer dispute',
    });
    await wallet.refund({
      paymentId,
      amount: Money.of('30.00'),
      approvedBy: support.userId,
      reason: 'Customer dispute',
    });

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('100.00');
    const entries = await prisma.ledgerEntry.findMany({
      where: { paymentId, type: 'REFUND' },
    });
    expect(entries).toHaveLength(1);
    const audits = await auditQuery.findByEntity({
      entityType: 'Payment',
      entityId: paymentId,
    });
    const refundAudit = audits.find(
      (entry) => entry.action === 'REFUND_PAYMENT',
    );
    expect(refundAudit).toMatchObject({
      actor: support.userId,
      reason: 'Customer dispute',
      details: {
        ledgerEntryId: entries[0].ledgerEntryId,
        ledgerType: 'REFUND',
      },
    });
  });

  it('supports customer card top-up and agent cash top-up with audit', async () => {
    await wallet.topUp({
      userId: customer.userId,
      amount: Money.of('50.00'),
      source: 'CARD',
      actorId: customer.userId,
      idempotencyKey: 'card-topup-1',
    });
    await wallet.topUp({
      userId: customer.userId,
      amount: Money.of('25.00'),
      source: 'AGENT_CASH',
      actorId: agent.userId,
      idempotencyKey: 'cash-topup-1',
    });

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('75.00');
    const entries = await prisma.ledgerEntry.findMany({
      where: { walletId: customer.walletId, type: 'TOP_UP' },
      orderBy: { createdAtUtc: 'asc' },
    });
    expect(entries).toHaveLength(2);
    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'Wallet', entityId: customer.walletId },
      orderBy: { whenUtc: 'asc' },
    });
    expect(audits).toHaveLength(2);
    const auditViews = await auditQuery.findByEntity({
      entityType: 'Wallet',
      entityId: customer.walletId,
    });
    expect(auditViews).toHaveLength(2);
    const cardEntry = entries.find(
      (entry) => entry.idempotencyKey === 'card-topup-1',
    );
    const cashEntry = entries.find(
      (entry) => entry.idempotencyKey === 'cash-topup-1',
    );
    expect(cardEntry).toBeDefined();
    expect(cashEntry).toBeDefined();
    expect(auditViews.map((view) => view.details)).toEqual(
      expect.arrayContaining([
        {
          ledgerEntryId: cardEntry!.ledgerEntryId,
          idempotencyKey: 'card-topup-1',
        },
        {
          ledgerEntryId: cashEntry!.ledgerEntryId,
          idempotencyKey: 'cash-topup-1',
        },
      ]),
    );
  });

  it('enforces actor permissions for top-ups and refunds', async () => {
    await expect(
      wallet.topUp({
        userId: customer.userId,
        amount: Money.of('10.00'),
        source: 'CARD',
        actorId: agent.userId,
        idempotencyKey: 'perm-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      wallet.topUp({
        userId: customer.userId,
        amount: Money.of('10.00'),
        source: 'AGENT_CASH',
        actorId: support.userId,
        idempotencyKey: 'perm-2',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      wallet.topUp({
        userId: agent.userId,
        amount: Money.of('10.00'),
        source: 'AGENT_CASH',
        actorId: agent.userId,
        idempotencyKey: 'perm-3',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await topUpCustomer('100.00');
    const paymentId = await holdPayment('30.00');
    await wallet.charge(paymentId);
    await expect(
      wallet.refund({
        paymentId,
        amount: Money.of('30.00'),
        approvedBy: customer.userId,
        reason: 'Self approval',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(await prisma.ledgerEntry.count({ where: { type: 'REFUND' } })).toBe(
      0,
    );
  });

  it('rejects invalid amounts without creating ledger or audit entries', async () => {
    await expect(
      wallet.topUp({
        userId: customer.userId,
        amount: Money.of('0.00'),
        source: 'CARD',
        actorId: customer.userId,
        idempotencyKey: 'invalid-1',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
    await expect(
      wallet.topUp({
        userId: customer.userId,
        amount: Money.of('-5.00'),
        source: 'CARD',
        actorId: customer.userId,
        idempotencyKey: 'invalid-2',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });

    await topUpCustomer('100.00');
    const paymentId = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '10.00',
    });
    await expect(
      wallet.hold({
        userId: customer.userId,
        paymentId,
        amount: Money.of('0.00'),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });

    expect(await prisma.ledgerEntry.count()).toBe(1);
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it('rolls back the ledger insert when the audit write fails', async () => {
    const failingAudit: AuditPort = {
      record: jest.fn().mockRejectedValue(new Error('audit write failed')),
    };
    const failingWallet = new WalletService(
      new PrismaUserRepository(prisma),
      new PrismaWalletRepository(prisma),
      new PrismaTransactionRunner(prisma),
      failingAudit,
    );

    await expect(
      failingWallet.topUp({
        userId: customer.userId,
        amount: Money.of('50.00'),
        source: 'CARD',
        actorId: customer.userId,
        idempotencyKey: 'rollback-1',
      }),
    ).rejects.toThrow('audit write failed');

    expect(await prisma.ledgerEntry.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('0.00');
  });

  it('HARD CASE 4: two concurrent holds on the same wallet allow exactly one', async () => {
    await topUpCustomer('100.00');
    const paymentA = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '80.00',
    });
    const paymentB = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '80.00',
    });

    const results = await Promise.all([
      wallet
        .hold({
          userId: customer.userId,
          paymentId: paymentA,
          amount: Money.of('80.00'),
        })
        .then(() => ({ fulfilled: true as const, error: undefined }))
        .catch((error: unknown) => ({ fulfilled: false as const, error })),
      wallet
        .hold({
          userId: customer.userId,
          paymentId: paymentB,
          amount: Money.of('80.00'),
        })
        .then(() => ({ fulfilled: true as const, error: undefined }))
        .catch((error: unknown) => ({ fulfilled: false as const, error })),
    ]);

    const fulfilled = results.filter((result) => result.fulfilled);
    const rejected = results.filter((result) => !result.fulfilled);
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].error).toBeInstanceOf(InsufficientFundsError);

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('20.00');
    expect(balances.held.toString()).toBe('80.00');
    expect(balances.available.isNegative()).toBe(false);

    const holds = await prisma.ledgerEntry.findMany({ where: { type: 'HOLD' } });
    expect(holds).toHaveLength(1);
    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'Payment' },
    });
    expect(audits).toHaveLength(1);
  });

  it('returns the original result for a sequential top-up with the same key and amount', async () => {
    await topUpCustomer('40.00', 'sequential-key');
    await topUpCustomer('40.00', 'sequential-key');

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('40.00');
    const entries = await prisma.ledgerEntry.findMany({
      where: { walletId: customer.walletId },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].idempotencyKey).toBe('sequential-key');
    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'Wallet', entityId: customer.walletId },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].details).toEqual({
      ledgerEntryId: entries[0].ledgerEntryId,
      idempotencyKey: 'sequential-key',
    });
  });

  it('rejects a top-up reusing a key with a different amount', async () => {
    await topUpCustomer('40.00', 'conflict-key');

    await expect(topUpCustomer('41.00', 'conflict-key')).rejects.toBeInstanceOf(
      IdempotencyConflictError,
    );

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('40.00');
    expect(await prisma.ledgerEntry.count()).toBe(1);
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it('creates one ledger entry and one audit row for concurrent top-ups with the same key', async () => {
    const results = await Promise.all([
      topUpCustomer('60.00', 'concurrent-key'),
      topUpCustomer('60.00', 'concurrent-key'),
    ]);

    expect(results).toHaveLength(2);
    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('60.00');
    const entries = await prisma.ledgerEntry.findMany({
      where: { walletId: customer.walletId, idempotencyKey: 'concurrent-key' },
    });
    expect(entries).toHaveLength(1);
    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'Wallet', entityId: customer.walletId },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].details).toEqual({
      ledgerEntryId: entries[0].ledgerEntryId,
      idempotencyKey: 'concurrent-key',
    });
  });

  it('allows two wallets to reuse the same top-up key without conflict', async () => {
    await topUpCustomer('15.00', 'shared-key');
    await topUpCustomer(
      '25.00',
      'shared-key',
      otherCustomer.userId,
      otherCustomer.userId,
    );

    expect(
      (await wallet.getBalances(customer.userId)).available.toString(),
    ).toBe('15.00');
    expect(
      (await wallet.getBalances(otherCustomer.userId)).available.toString(),
    ).toBe('25.00');
    const entries = await prisma.ledgerEntry.findMany({
      where: { idempotencyKey: 'shared-key' },
    });
    expect(entries).toHaveLength(2);
    expect(new Set(entries.map((entry) => entry.walletId)).size).toBe(2);
    expect(await prisma.auditLog.count()).toBe(2);
  });

  it('leaves null idempotency keys unaffected for non-top-up entries', async () => {
    await topUpCustomer('100.00');
    const paymentA = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '10.00',
    });
    const paymentB = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '20.00',
    });
    await wallet.hold({
      userId: customer.userId,
      paymentId: paymentA,
      amount: Money.of('10.00'),
    });
    await wallet.hold({
      userId: customer.userId,
      paymentId: paymentB,
      amount: Money.of('20.00'),
    });

    const nullKeyEntries = await prisma.ledgerEntry.findMany({
      where: { idempotencyKey: null },
    });
    expect(nullKeyEntries).toHaveLength(2);
    expect(nullKeyEntries.every((entry) => entry.type === 'HOLD')).toBe(true);
    expect(await prisma.ledgerEntry.count()).toBe(3);
  });

  it('lists payment ledger entries as string views with signed deltas', async () => {
    await topUpCustomer('100.00');
    const paymentId = await holdPayment('30.00');
    await wallet.charge(paymentId);
    await wallet.creditFeeIncome(paymentId, Money.of('2.50'));
    await wallet.refund({
      paymentId,
      amount: Money.of('10.00'),
      approvedBy: support.userId,
      reason: 'Partial refund',
    });

    const views = await ledgerQuery.listEntriesByPayment(paymentId);

    expect(views.map((view) => view.type).sort()).toEqual([
      'CHARGE',
      'FEE_INCOME',
      'HOLD',
      'REFUND',
    ]);
    const byType = Object.fromEntries(
      views.map((view) => [view.type, view]),
    );
    expect(byType.HOLD).toMatchObject({
      walletId: customer.walletId,
      paymentId,
      availableDelta: '-30.00',
      heldDelta: '30.00',
    });
    expect(byType.CHARGE).toMatchObject({
      walletId: customer.walletId,
      paymentId,
      availableDelta: '0.00',
      heldDelta: '-30.00',
    });
    expect(byType.FEE_INCOME).toMatchObject({
      walletId: system.walletId,
      paymentId,
      availableDelta: '2.50',
      heldDelta: '0.00',
    });
    expect(byType.REFUND).toMatchObject({
      walletId: customer.walletId,
      paymentId,
      availableDelta: '10.00',
      heldDelta: '0.00',
    });
    for (const view of views) {
      expect(typeof view.id).toBe('string');
      expect(view.id.length).toBeGreaterThan(0);
      expect(view.createdAt).toBe(new Date(view.createdAt).toISOString());
    }
    expect(
      await ledgerQuery.listEntriesByPayment(
        '99999999-9999-4999-8999-999999999999',
      ),
    ).toEqual([]);
  });

  it('orders payment ledger views by created time then id', async () => {
    await topUpCustomer('100.00');
    const paymentId = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '10.00',
    });
    const earlier = new Date('2026-12-18T10:00:01.000Z');
    const later = new Date('2026-12-18T10:00:02.000Z');
    await prisma.ledgerEntry.create({
      data: {
        ledgerEntryId: '00000000-0000-4000-8000-000000000202',
        walletId: customer.walletId,
        paymentId,
        type: 'CHARGE',
        amount: '10.00',
        createdAtUtc: later,
      },
    });
    await prisma.ledgerEntry.create({
      data: {
        ledgerEntryId: '00000000-0000-4000-8000-000000000201',
        walletId: customer.walletId,
        paymentId,
        type: 'HOLD',
        amount: '10.00',
        createdAtUtc: later,
      },
    });
    await prisma.ledgerEntry.create({
      data: {
        ledgerEntryId: '00000000-0000-4000-8000-000000000199',
        walletId: customer.walletId,
        paymentId,
        type: 'REFUND',
        amount: '10.00',
        createdAtUtc: earlier,
      },
    });

    const views = await ledgerQuery.listEntriesByPayment(paymentId);

    expect(views.map((view) => view.id)).toEqual([
      '00000000-0000-4000-8000-000000000199',
      '00000000-0000-4000-8000-000000000201',
      '00000000-0000-4000-8000-000000000202',
    ]);
    expect(views.map((view) => view.type)).toEqual([
      'REFUND',
      'HOLD',
      'CHARGE',
    ]);
    expect(views[0].createdAt).toBe(earlier.toISOString());
    expect(views[1].createdAt).toBe(later.toISOString());
  });
});

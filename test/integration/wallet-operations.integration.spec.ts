import type { AuditPort } from '../../src/shared/ports';
import { ForbiddenError, InsufficientFundsError } from '../../src/shared/errors';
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
  let auditQuery: AuditQueryService;
  let customer: TestUser;
  let agent: TestUser;
  let support: TestUser;
  let system: TestUser;

  beforeEach(async () => {
    prisma = createTestPrisma();
    await prisma.$connect();
    await resetDatabase(prisma);

    system = await createSystemUser(prisma);
    customer = await createUserWithWallet(prisma, { name: 'Customer' });
    agent = await createUserWithWallet(prisma, { role: 'AGENT' });
    support = await createUserWithWallet(prisma, { role: 'SUPPORT' });

    const auditRepository = new PrismaAuditRepository(prisma);
    const audit = new AuditService(auditRepository, new FixedClock());
    auditQuery = new AuditQueryService(auditRepository);
    const runner = new PrismaTransactionRunner(prisma);
    const users = new PrismaUserRepository(prisma);
    const wallets = new PrismaWalletRepository(prisma);
    wallet = new WalletService(users, wallets, runner, audit);
  });

  afterEach(async () => {
    await prisma.$disconnect();
  });

  async function topUpCustomer(amount: string): Promise<void> {
    await wallet.topUp({
      userId: customer.userId,
      amount: Money.of(amount),
      source: 'CARD',
      actorId: customer.userId,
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

    const audits = await auditQuery.findByPayment(paymentId);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorUserId: customer.userId,
      what: 'HOLD_FUNDS',
      entityType: 'PAYMENT',
      entityId: paymentId,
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
    const audits = await auditQuery.findByPayment(paymentId);
    const refundAudit = audits.find((entry) => entry.what === 'REFUND_PAYMENT');
    expect(refundAudit).toMatchObject({
      actorUserId: support.userId,
      why: 'Customer dispute',
      details: expect.objectContaining({ approvedBy: support.userId }),
    });
  });

  it('supports customer card top-up and agent cash top-up with audit', async () => {
    await wallet.topUp({
      userId: customer.userId,
      amount: Money.of('50.00'),
      source: 'CARD',
      actorId: customer.userId,
    });
    await wallet.topUp({
      userId: customer.userId,
      amount: Money.of('25.00'),
      source: 'AGENT_CASH',
      actorId: agent.userId,
    });

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('75.00');
    const entries = await prisma.ledgerEntry.findMany({
      where: { walletId: customer.walletId, type: 'TOP_UP' },
      orderBy: { createdAtUtc: 'asc' },
    });
    expect(entries).toHaveLength(2);
    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'WALLET', entityId: customer.walletId },
      orderBy: { whenUtc: 'asc' },
    });
    expect(audits).toHaveLength(2);
  });

  it('enforces actor permissions for top-ups and refunds', async () => {
    await expect(
      wallet.topUp({
        userId: customer.userId,
        amount: Money.of('10.00'),
        source: 'CARD',
        actorId: agent.userId,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      wallet.topUp({
        userId: customer.userId,
        amount: Money.of('10.00'),
        source: 'AGENT_CASH',
        actorId: support.userId,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      wallet.topUp({
        userId: agent.userId,
        amount: Money.of('10.00'),
        source: 'AGENT_CASH',
        actorId: agent.userId,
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
      }),
    ).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
    await expect(
      wallet.topUp({
        userId: customer.userId,
        amount: Money.of('-5.00'),
        source: 'CARD',
        actorId: customer.userId,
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

    const results = await Promise.allSettled([
      wallet.hold({
        userId: customer.userId,
        paymentId: paymentA,
        amount: Money.of('80.00'),
      }),
      wallet.hold({
        userId: customer.userId,
        paymentId: paymentB,
        amount: Money.of('80.00'),
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      InsufficientFundsError,
    );

    const balances = await wallet.getBalances(customer.userId);
    expect(balances.available.toString()).toBe('20.00');
    expect(balances.held.toString()).toBe('80.00');
    expect(balances.available.isNegative()).toBe(false);

    const holds = await prisma.ledgerEntry.findMany({ where: { type: 'HOLD' } });
    expect(holds).toHaveLength(1);
    const audits = await prisma.auditLog.findMany({ where: { entityType: 'PAYMENT' } });
    expect(audits).toHaveLength(1);
  });
});

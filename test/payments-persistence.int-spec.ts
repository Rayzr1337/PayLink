import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { PrismaTransactionRunner } from '../src/modules/accounts-wallet/infrastructure/prisma-transaction.runner';
import { PrismaPaymentRepository } from '../src/modules/payments/infrastructure/prisma-payment.repository';
import { PrismaPaymentQuery } from '../src/modules/payments/infrastructure/prisma-payment-query';
import { PaymentService } from '../src/modules/payments/application/payment-service';
import { Payment } from '../src/modules/payments/domain/payment';
import {
  FakeCatalog,
  FakeFee,
  FakeFraud,
  InMemoryWallet,
  FakeBillerGateway,
  FakeCommission,
  InMemoryAudit,
  FixedClock,
  type CatalogService,
} from '../src/shared/testing';
import { InProcessEventBus } from '../src/shared/event-bus';
import { Money } from '../src/shared/money';
import { PaymentStatus } from '../src/modules/payments/domain/payment-status';
import { CallbacksController } from '../src/modules/biller-integration/api/callbacks.controller';
import {
  DuplicatePaymentError,
  ConcurrentTransitionError,
  RefundRequestConflictError,
} from '../src/modules/payments/application/payment-repository';
import { PAYMENT_RESULT_PORT } from '../src/shared/ports';

const ELECTRICITY_SERVICE_ID = '00000000-0000-4000-8000-000000000031';
const DAY_START = new Date('2026-12-18T00:00:00.000Z');

function serviceDefinition(overrides: Partial<CatalogService> = {}): CatalogService {
  return {
    serviceId: ELECTRICITY_SERVICE_ID,
    billerCode: 'ELECTROCO',
    requiredFields: ['meterNumber'],
    minAmount: Money.of('5.00'),
    maxAmount: Money.of('10000.00'),
    active: true,
    ...overrides,
  };
}

describe('Payments persistence (PostgreSQL)', () => {
  let prisma: PrismaService;
  let createdUsers: string[];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    createdUsers = [];
  });


  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await prisma.refundRequest.deleteMany({});
    await prisma.paymentStatusHistory.deleteMany({});
    await prisma.payment.deleteMany({});
    createdUsers = [];
  });

  afterEach(async () => {
    for (const userId of createdUsers) {
      await prisma.user.delete({ where: { userId } }).catch(() => undefined);
    }
  });

  async function createTestUser(): Promise<string> {
    const phone = `+${randomUUID().replace(/-/g, '').slice(0, 15)}`;
    const user = await prisma.user.create({
      data: {
        name: `Test User ${phone}`,
        phone,
        role: 'CUSTOMER',
        verificationLevel: 'BASIC',
        wallet: { create: {} },
      },
      include: { wallet: true },
    });
    createdUsers.push(user.userId);
    return user.userId;
  }

  function makePayment(userId: string, overrides: Record<string, unknown> = {}): Payment {
    return new Payment({
      id: overrides.id ?? randomUUID(),
      reference: overrides.reference ?? `PL-20261218-${randomUUID().slice(0, 8).toUpperCase()}`,
      userId,
      agentUserId: undefined,
      serviceId: ELECTRICITY_SERVICE_ID,
      billerCode: 'ELECTROCO',
      channel: 'APP',
      idempotencyKey: overrides.idempotencyKey ?? `idem-${randomUUID().slice(0, 8)}`,
      requestHash: overrides.requestHash ?? `hash-${randomUUID().slice(0, 8)}`,
      billAmount: overrides.billAmount ?? Money.of('100.00'),
      fee: overrides.fee ?? Money.of('2.50'),
      customerInputs: { meterNumber: '12345' },
      status: overrides.status ?? PaymentStatus.INITIATED,
      createdAt: new Date('2026-12-18T10:00:00.000Z'),
    });
  }

  it('creates and reloads a payment with Decimal precision', async () => {
    const userId = await createTestUser();
    const repository = new PrismaPaymentRepository(prisma);

    const payment = makePayment(userId, {
      reference: 'PL-20261218-TEST01',
      idempotencyKey: 'idem-key-1',
      requestHash: 'hash-1',
      billAmount: Money.of('123.45'),
      fee: Money.of('2.50'),
    });

    await repository.create(payment);

    const stored = await repository.findByReference('PL-20261218-TEST01');
    expect(stored).not.toBeNull();
    expect(stored?.billAmount.toString()).toBe('123.45');
    expect(stored?.fee.toString()).toBe('2.50');
    expect(stored?.total().toString()).toBe('125.95');
    expect(stored?.reference).toBe('PL-20261218-TEST01');
    expect(stored?.userId).toBe(userId);
    expect(stored?.billerCode).toBe('ELECTROCO');
    expect(stored?.requestHash).toBe('hash-1');
    expect(stored?.idempotencyKey).toBe('idem-key-1');
  });

  it('persists history in order with reasons', async () => {
    const userId = await createTestUser();
    const repository = new PrismaPaymentRepository(prisma);

    const payment = makePayment(userId, {
      reference: 'PL-20261218-TEST02',
      idempotencyKey: 'idem-key-2',
      requestHash: 'hash-2',
    });

    payment.transitionTo(PaymentStatus.FUNDS_HELD, 'Funds held');
    payment.transitionTo(PaymentStatus.SENT_TO_BILLER, 'Sent to biller');
    await repository.create(payment);

    const stored = await repository.findByReference('PL-20261218-TEST02');
    expect(stored).not.toBeNull();
    expect(stored?.history.map((entry) => [entry.from, entry.to])).toEqual([
      [PaymentStatus.INITIATED, PaymentStatus.FUNDS_HELD],
      [PaymentStatus.FUNDS_HELD, PaymentStatus.SENT_TO_BILLER],
    ]);
    expect(stored?.history[0].reason).toBe('Funds held');
    expect(stored?.history[1].reason).toBe('Sent to biller');
    expect(stored?.pendingHistory).toHaveLength(0);
  });

  it('looks up only UNKNOWN payments within the requested UTC day', async () => {
    const userId = await createTestUser();
    const repository = new PrismaPaymentRepository(prisma);
    const matching = makePayment(userId, {
      reference: 'PL-20261218-LOOKUP01',
      status: PaymentStatus.UNKNOWN,
    });
    const nextDay = makePayment(userId, {
      reference: 'PL-20261218-LOOKUP02',
      idempotencyKey: 'idem-lookup-2',
      requestHash: 'hash-lookup-2',
      status: PaymentStatus.UNKNOWN,
    });
    const completed = makePayment(userId, {
      reference: 'PL-20261218-LOOKUP03',
      idempotencyKey: 'idem-lookup-3',
      requestHash: 'hash-lookup-3',
      status: PaymentStatus.COMPLETED,
    });

    await repository.create(matching);
    await repository.create(nextDay);
    await repository.create(completed);
    await prisma.payment.update({
      where: { paymentId: matching.id },
      data: { createdAtUtc: new Date('2026-12-18T23:59:59.999Z') },
    });
    await prisma.payment.update({
      where: { paymentId: nextDay.id },
      data: { createdAtUtc: new Date('2026-12-19T00:00:00.000Z') },
    });
    await prisma.payment.update({
      where: { paymentId: completed.id },
      data: { createdAtUtc: new Date('2026-12-18T12:00:00.000Z') },
    });

    const query = new PrismaPaymentQuery(repository);
    const unknownPayments = await query.listUnknownByBillerAndDate(
      'ELECTROCO',
      '2026-12-18',
    );

    expect(unknownPayments).toEqual([
      { reference: matching.reference, billAmount: matching.billAmount },
    ]);
  });

  it('persists one refund request and compare-and-sets approval', async () => {
    const userId = await createTestUser();
    const repository = new PrismaPaymentRepository(prisma);
    const payment = makePayment(userId, { reference: 'PL-20261218-REFUND01' });
    await repository.create(payment);
    payment.transitionTo(PaymentStatus.FUNDS_HELD, 'Funds held');
    await repository.save(payment, PaymentStatus.INITIATED);
    payment.transitionTo(PaymentStatus.SENT_TO_BILLER, 'Sent to biller');
    await repository.save(payment, PaymentStatus.FUNDS_HELD);
    payment.transitionTo(PaymentStatus.COMPLETED, 'Biller confirmed payment');
    await repository.save(payment, PaymentStatus.SENT_TO_BILLER);

    const requestedAtUtc = new Date('2026-12-18T10:00:00.000Z');
    const refundRequest = {
      refundRequestId: randomUUID(),
      paymentId: payment.id,
      requestedByUserId: userId,
      reason: 'Duplicate payment',
      status: 'REQUESTED' as const,
      requestedAtUtc,
    };
    await repository.createRefundRequest(refundRequest);
    expect(await repository.findRefundRequest(payment.id)).toMatchObject({
      ...refundRequest,
      status: 'REQUESTED',
    });
    await expect(
      repository.createRefundRequest(refundRequest),
    ).rejects.toBeInstanceOf(RefundRequestConflictError);

    const approvedAtUtc = new Date('2026-12-18T10:05:00.000Z');
    await repository.approveRefundRequest(payment.id, userId, approvedAtUtc);
    expect(await repository.findRefundRequest(payment.id)).toMatchObject({
      ...refundRequest,
      status: 'APPROVED',
      approvedByUserId: userId,
      approvedAtUtc,
    });
    await expect(
      repository.approveRefundRequest(payment.id, userId, approvedAtUtc),
    ).rejects.toBeInstanceOf(RefundRequestConflictError);
  });

  it('throws DuplicatePaymentError on unique idempotency violation', async () => {
    const userId = await createTestUser();
    const repository = new PrismaPaymentRepository(prisma);

    const base = makePayment(userId, {
      reference: 'PL-20261218-TEST03',
      idempotencyKey: 'idem-key-3',
      requestHash: 'hash-3',
    });

    await repository.create(base);

    const duplicate = makePayment(userId, {
      reference: 'PL-20261218-TEST03-DUP',
      idempotencyKey: 'idem-key-3',
      requestHash: 'hash-3',
    });

    await expect(repository.create(duplicate)).rejects.toBeInstanceOf(DuplicatePaymentError);

    const count = await repository.countCreatedSince(userId, DAY_START);
    expect(count).toBe(1);
  });

  it('compare-and-set: exactly one concurrent save succeeds', async () => {
    const userId = await createTestUser();
    const repository = new PrismaPaymentRepository(prisma);

    const payment = makePayment(userId, {
      reference: 'PL-20261218-TEST04',
      idempotencyKey: 'idem-key-4',
      requestHash: 'hash-4',
    });
    await repository.create(payment);

    const clone1 = payment.clone();
    const clone2 = payment.clone();

    clone1.transitionTo(PaymentStatus.FUNDS_HELD, 'First hold');
    clone2.transitionTo(PaymentStatus.FUNDS_HELD, 'Second hold');

    const results = await Promise.all([
      repository.save(clone1, PaymentStatus.INITIATED).then(() => 'success').catch((e: unknown) => e),
      repository.save(clone2, PaymentStatus.INITIATED).then(() => 'success').catch((e: unknown) => e),
    ]);

    const successes = results.filter((r) => r === 'success');
    const failures = results.filter((r) => r instanceof ConcurrentTransitionError);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const stored = await repository.findByReference('PL-20261218-TEST04');
    expect(stored?.status).toBe(PaymentStatus.FUNDS_HELD);
  });

  it('counts and sums respect status filter and time window', async () => {
    const userId = await createTestUser();
    const repository = new PrismaPaymentRepository(prisma);

    await repository.create(makePayment(userId, {
      reference: 'PL-20261218-COUNT1',
      idempotencyKey: 'idem-5-1',
      requestHash: 'hash-5-1',
      billAmount: Money.of('100.00'),
      fee: Money.of('2.50'),
      status: PaymentStatus.COMPLETED,
    }));
    await repository.create(makePayment(userId, {
      reference: 'PL-20261218-COUNT2',
      idempotencyKey: 'idem-5-2',
      requestHash: 'hash-5-2',
      billAmount: Money.of('50.00'),
      fee: Money.of('2.50'),
      status: PaymentStatus.FUNDS_HELD,
    }));
    await repository.create(makePayment(userId, {
      reference: 'PL-20261218-COUNT3',
      idempotencyKey: 'idem-5-3',
      requestHash: 'hash-5-3',
      billAmount: Money.of('200.00'),
      fee: Money.of('2.50'),
      status: PaymentStatus.REJECTED,
    }));

    const count = await repository.countCreatedSince(userId, DAY_START);
    expect(count).toBe(3);

    const sum = await repository.sumTotalsSince(userId, DAY_START);
    expect(sum.toString()).toBe('155.00');

    const sumAfter = await repository.sumTotalsSince(userId, new Date('2026-12-19T00:00:00.000Z'));
    expect(sumAfter.toString()).toBe('0.00');
  });

  it('full PaymentService flow: hard case 1 - same idempotency key via Promise.all', async () => {
    const userId = await createTestUser();

    const wallet = new InMemoryWallet();
    await wallet.topUp({
      userId,
      amount: Money.of('1000.00'),
      source: 'CARD',
      actorId: userId,
      idempotencyKey: 'topup-service-1',
    });

    const catalog = new FakeCatalog([serviceDefinition()]);
    const fee = new FakeFee();
    const fraud = new FakeFraud();
    const biller = new FakeBillerGateway();
    const commission = new FakeCommission();
    const audit = new InMemoryAudit();
    const clock = new FixedClock(new Date('2026-12-18T10:00:00.000Z'));
    const eventBus = new InProcessEventBus();

    const repository = new PrismaPaymentRepository(prisma);
    const svc = new PaymentService(
      repository,
      catalog,
      fee,
      fraud,
      wallet,
      biller,
      commission,
      eventBus,
      audit,
      clock,
      wallet,
      audit,
      new PrismaTransactionRunner(prisma),
    );

    const results = await Promise.all([
      svc.pay({ userId, serviceId: ELECTRICITY_SERVICE_ID, customerInputs: { meterNumber: '12345' }, billAmount: Money.of('100.00'), channel: 'APP', idempotencyKey: 'idem-hard-1' }),
      svc.pay({ userId, serviceId: ELECTRICITY_SERVICE_ID, customerInputs: { meterNumber: '12345' }, billAmount: Money.of('100.00'), channel: 'APP', idempotencyKey: 'idem-hard-1' }),
    ]);

    expect(results[0].reference).toBe(results[1].reference);
    expect(results[0].status).toBe(PaymentStatus.COMPLETED);

    const count = await repository.countCreatedSince(userId, DAY_START);
    expect(count).toBe(1);

    const holds = wallet.entries.filter((entry) => entry.type === 'HOLD');
    expect(holds).toHaveLength(1);
    const charges = wallet.entries.filter((entry) => entry.type === 'CHARGE');
    expect(charges).toHaveLength(1);
  });

  it('full PaymentService flow: hard case 6 - two simultaneous CONFIRMED results', async () => {
    const userId = await createTestUser();

    const wallet = new InMemoryWallet();
    await wallet.topUp({
      userId,
      amount: Money.of('1000.00'),
      source: 'CARD',
      actorId: userId,
      idempotencyKey: 'topup-service-6',
    });

    const catalog = new FakeCatalog([serviceDefinition({ serviceId: ELECTRICITY_SERVICE_ID, billerCode: 'TOPUPNET', requiredFields: [] })]);
    const fee = new FakeFee();
    const fraud = new FakeFraud();
    const biller = new FakeBillerGateway({ defaultPayResult: { outcome: 'ACCEPTED_ASYNC' } });
    const commission = new FakeCommission();
    const audit = new InMemoryAudit();
    const clock = new FixedClock(new Date('2026-12-18T10:00:00.000Z'));
    const eventBus = new InProcessEventBus();

    const repository = new PrismaPaymentRepository(prisma);
    const svc = new PaymentService(
      repository,
      catalog,
      fee,
      fraud,
      wallet,
      biller,
      commission,
      eventBus,
      audit,
      clock,
      wallet,
      audit,
      new PrismaTransactionRunner(prisma),
    );

    const payment = await svc.pay({
      userId,
      serviceId: ELECTRICITY_SERVICE_ID,
      customerInputs: {},
      billAmount: Money.of('100.00'),
      channel: 'APP',
      idempotencyKey: 'idem-hard-6',
    });
    expect(payment.status).toBe(PaymentStatus.SENT_TO_BILLER);

    const results = await Promise.all([
      svc.applyBillerResult({ reference: payment.reference, outcome: 'CONFIRMED', source: 'CALLBACK' }),
      svc.applyBillerResult({ reference: payment.reference, outcome: 'CONFIRMED', source: 'RETRY' }),
    ]);

    expect([...results].sort((a, b) => a.localeCompare(b))).toEqual(['APPLIED', 'IGNORED_DUPLICATE']);

    const stored = await repository.findByReference(payment.reference);
    expect(stored?.status).toBe(PaymentStatus.COMPLETED);

    const charges = wallet.entries.filter((entry) => entry.type === 'CHARGE');
    expect(charges).toHaveLength(1);
  });

  it('TopUpNet duplicate callback reaches PaymentService and applies effects once', async () => {
    const userId = await createTestUser();
    const wallet = new InMemoryWallet();
    await wallet.topUp({
      userId,
      amount: Money.of('1000.00'),
      source: 'CARD',
      actorId: userId,
      idempotencyKey: 'topup-callback-duplicate',
    });

    const catalog = new FakeCatalog([
      serviceDefinition({ billerCode: 'TOPUPNET', requiredFields: [] }),
    ]);
    const fee = new FakeFee();
    const fraud = new FakeFraud();
    const biller = new FakeBillerGateway({
      defaultPayResult: { outcome: 'ACCEPTED_ASYNC' },
    });
    const commission = new FakeCommission();
    const audit = new InMemoryAudit();
    const clock = new FixedClock(new Date('2026-12-18T10:00:00.000Z'));
    const eventBus = new InProcessEventBus();
    const repository = new PrismaPaymentRepository(prisma);
    const paymentService = new PaymentService(
      repository,
      catalog,
      fee,
      fraud,
      wallet,
      biller,
      commission,
      eventBus,
      audit,
      clock,
      wallet,
      audit,
      new PrismaTransactionRunner(prisma),
    );
    const payment = await paymentService.pay({
      userId,
      serviceId: ELECTRICITY_SERVICE_ID,
      customerInputs: {},
      billAmount: Money.of('100.00'),
      channel: 'APP',
      idempotencyKey: 'topup-callback-payment',
    });
    expect(payment.status).toBe(PaymentStatus.SENT_TO_BILLER);

    const moduleRef = await Test.createTestingModule({
      controllers: [CallbacksController],
      providers: [
        { provide: PAYMENT_RESULT_PORT, useValue: paymentService },
      ],
    }).compile();
    const app = moduleRef.createNestApplication<INestApplication<App>>();
    await app.init();

    const callback = () =>
      request(app.getHttpServer())
        .post('/callbacks/topupnet')
        .send({ reference: payment.reference, status: 'success' });
    const first = await callback().expect(200);
    const duplicate = await callback().expect(200);

    expect(first.body).toMatchObject({ status: 'APPLIED' });
    expect(duplicate.body).toMatchObject({ status: 'IGNORED_DUPLICATE' });
    expect(
      wallet.entries.filter((entry) => entry.type === 'CHARGE'),
    ).toHaveLength(1);
    expect(
      audit.entries.filter(
        (entry) => entry.action === 'DUPLICATE_RESULT_IGNORED',
      ),
    ).toHaveLength(1);
    expect(
      (await repository.findByReference(payment.reference))?.status,
    ).toBe(PaymentStatus.COMPLETED);

    await app.close();
  });
});
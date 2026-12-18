import {
  BusinessRuleError,
  ForbiddenError,
  IdempotencyConflictError,
  InvalidTransitionError,
  NotFoundError,
} from '../../../shared/errors';
import type {
  PaymentCompleted,
  PaymentFailed,
  PaymentRefunded,
} from '../../../shared/events';
import { InProcessEventBus } from '../../../shared/event-bus';
import { Money } from '../../../shared/money';
import type { TransactionRunner } from '../../../shared/transaction-runner';
import type {
  BillerGatewayPort,
  PaymentResultPort,
} from '../../../shared/ports';
import {
  FakeBillerGateway,
  FakeCatalog,
  FakeCommission,
  FakeFee,
  FakeFraud,
  FixedClock,
  InMemoryAudit,
  InMemoryWallet,
  type CatalogService,
} from '../../../shared/testing';
import { PaymentStatus } from '../domain/payment-status';
import { PaymentQuery, InMemoryPaymentRepository } from '../testing/in-memory-payment-repository';
import { PaymentService, type PayCommand } from './payment-service';

const DAY_START = new Date('2026-12-18T00:00:00.000Z');
const CLOCK_NOW = new Date('2026-12-18T10:00:00.000Z');

function serviceDefinition(
  overrides: Partial<CatalogService> = {},
): CatalogService {
  return {
    serviceId: 'service-1',
    billerCode: 'ELECTROCO',
    requiredFields: ['meterNumber'],
    minAmount: Money.of('5.00'),
    maxAmount: Money.of('10000.00'),
    active: true,
    ...overrides,
  };
}

function payCommand(overrides: Partial<PayCommand> = {}): PayCommand {
  return {
    userId: 'user-1',
    serviceId: 'service-1',
    customerInputs: { meterNumber: '12345' },
    billAmount: Money.of('100.00'),
    channel: 'APP',
    idempotencyKey: 'key-1',
    ...overrides,
  };
}

function gatewayWithPay(
  pay: BillerGatewayPort['pay'],
): BillerGatewayPort {
  return {
    inquiry: async () => ({ amountDue: Money.of('100.00') }),
    pay,
    queryStatus: async () => ({ outcome: 'PENDING' }),
  };
}

interface FixtureOptions {
  catalog?: FakeCatalog;
  fee?: FakeFee;
  fraud?: FakeFraud;
  wallet?: InMemoryWallet;
  biller?: FakeBillerGateway;
  gateway?: BillerGatewayPort;
  commission?: FakeCommission;
  audit?: InMemoryAudit;
  clock?: FixedClock;
  fundedAmount?: string | null;
}

async function createFixture(options: FixtureOptions = {}) {
  const repository = new InMemoryPaymentRepository();
  const catalog =
    options.catalog ?? new FakeCatalog([serviceDefinition()]);
  const fee = options.fee ?? new FakeFee();
  const fraud = options.fraud ?? new FakeFraud();
  const wallet = options.wallet ?? new InMemoryWallet();
  const biller = options.biller ?? new FakeBillerGateway();
  const gateway = options.gateway ?? biller;
  const commission = options.commission ?? new FakeCommission();
  const audit = options.audit ?? new InMemoryAudit();
  const clock = options.clock ?? new FixedClock(CLOCK_NOW);
  const transactions: TransactionRunner = {
    async run<T>(fn: () => Promise<T>): Promise<T> {
      const restoreAudit = audit.snapshot();
      const restoreWallet = wallet.snapshot();
      const restorePayments = repository.snapshot();
      try {
        return await fn();
      } catch (error: unknown) {
        restorePayments();
        restoreWallet();
        restoreAudit();
        throw error;
      }
    },
  };
  const eventBus = new InProcessEventBus();
  const events = {
    completed: [] as PaymentCompleted[],
    failed: [] as PaymentFailed[],
    refunded: [] as PaymentRefunded[],
  };

  eventBus.subscribe<PaymentCompleted>('PaymentCompleted', async (event) => {
    events.completed.push(event);
  });
  eventBus.subscribe<PaymentFailed>('PaymentFailed', async (event) => {
    events.failed.push(event);
  });
  eventBus.subscribe<PaymentRefunded>('PaymentRefunded', async (event) => {
    events.refunded.push(event);
  });

  if (options.fundedAmount !== null) {
    await wallet.topUp({
      userId: 'user-1',
      amount: Money.of(options.fundedAmount ?? '1000.00'),
      source: 'CARD',
      actorId: 'user-1',
      idempotencyKey: 'topup-1',
    });
  }

  const service = new PaymentService(
    repository,
    catalog,
    fee,
    fraud,
    wallet,
    gateway,
    commission,
    eventBus,
    audit,
    clock,
    wallet,
    audit,
    transactions,
  );
  const query = new PaymentQuery(repository);

  return {
    service,
    query,
    repository,
    catalog,
    fee,
    fraud,
    wallet,
    biller,
    gateway,
    commission,
    audit,
    clock,
    eventBus,
    events,
  };
}

describe('PaymentService.pay', () => {
  it('calculates inquiry totals without creating a payment', async () => {
    const fixture = await createFixture();

    await expect(
      fixture.service.inquiry({
        serviceId: 'service-1',
        customerInputs: { meterNumber: '12345' },
      }),
    ).resolves.toEqual({
      billAmount: '100.00',
      fee: '2.50',
      total: '102.50',
    });
    expect(await fixture.repository.countCreatedSince('user-1', DAY_START)).toBe(0);
    expect(fixture.biller.inquiryCalls).toHaveLength(1);
    expect(fixture.fee.feeCalls).toHaveLength(1);
  });

  it('rejects inquiry for an inactive service or missing required inputs', async () => {
    const inactive = await createFixture({
      catalog: new FakeCatalog([
        serviceDefinition({ active: false }),
      ]),
    });
    await expect(
      inactive.service.inquiry({
        serviceId: 'service-1',
        customerInputs: { meterNumber: '12345' },
      }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
    expect(inactive.biller.inquiryCalls).toHaveLength(0);

    const fixture = await createFixture();
    await expect(
      fixture.service.inquiry({
        serviceId: 'service-1',
        customerInputs: {},
      }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
    expect(fixture.biller.inquiryCalls).toHaveLength(0);
  });

  it('requests and approves a completed payment refund once', async () => {
    const fixture = await createFixture();
    const payment = await fixture.service.pay(payCommand());

    const request = await fixture.service.requestRefund(
      payment.reference,
      'user-1',
      'Duplicate bill payment',
    );
    expect(request.status).toBe('REQUESTED');
    await expect(
      fixture.service.requestRefund(
        payment.reference,
        'user-1',
        'Duplicate bill payment',
      ),
    ).rejects.toThrow();

    const refunded = await fixture.service.approveRefund(
      payment.reference,
      'support-1',
    );
    expect(refunded.status).toBe(PaymentStatus.REFUNDED);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'REFUND'),
    ).toHaveLength(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'FEE_INCOME'),
    ).toHaveLength(1);
    expect(fixture.events.refunded).toHaveLength(1);
    await expect(
      fixture.service.approveRefund(payment.reference, 'support-1'),
    ).rejects.toBeInstanceOf(InvalidTransitionError);
  });

  it('rejects refund requests from another user and for non-completed payments', async () => {
    const fixture = await createFixture();
    const completed = await fixture.service.pay(payCommand());
    await expect(
      fixture.service.requestRefund(
        completed.reference,
        'another-user',
        'wrong owner',
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    fixture.biller.scriptPay({ outcome: 'ACCEPTED_ASYNC' });
    const pending = await fixture.service.pay(
      payCommand({ idempotencyKey: 'pending-refund' }),
    );
    await expect(
      fixture.service.requestRefund(
        pending.reference,
        'user-1',
        'not completed',
      ),
    ).rejects.toBeInstanceOf(InvalidTransitionError);
  });

  it('returns ordered support payment, history, ledger, and audit details', async () => {
    const fixture = await createFixture();
    const result = await fixture.service.pay(payCommand());
    const payment = await fixture.service.getPayment(result.reference);
    await fixture.audit.record({
      actor: 'support-1',
      action: 'REVIEW_PAYMENT',
      entityType: 'Payment',
      entityId: payment.id,
      reason: 'Reviewed',
      at: new Date('2026-12-18T10:01:00.000Z'),
    });

    const supportDetails = await fixture.service.getSupportDetails(result.reference);
    expect(supportDetails.history.map((entry) => entry.to)).toEqual([
      PaymentStatus.FUNDS_HELD,
      PaymentStatus.SENT_TO_BILLER,
      PaymentStatus.COMPLETED,
    ]);
    expect(supportDetails.history.map((entry) => entry.reason)).toEqual([
      'Funds held',
      'Sent to biller',
      'Biller confirmed payment',
    ]);
    expect(supportDetails.ledger.map((entry) => entry.type)).toEqual([
      'HOLD',
      'CHARGE',
      'FEE_INCOME',
    ]);
    expect(supportDetails.audit.map((entry) => entry.action)).toEqual([
      'REVIEW_PAYMENT',
    ]);
    expect(supportDetails.payment).toMatchObject({
      reference: result.reference,
      userId: 'user-1',
      billAmount: '100.00',
      fee: '2.50',
      total: '102.50',
    });
  });

  it('rolls back charge and terminal state together, then retries once', async () => {
    const fixture = await createFixture();
    const charge = fixture.wallet.charge.bind(fixture.wallet);
    const failingCharge = jest
      .spyOn(fixture.wallet, 'charge')
      .mockImplementation(async (paymentId) => {
        await charge(paymentId);
        throw new Error('injected charge failure');
      });

    await expect(fixture.service.pay(payCommand())).rejects.toThrow(
      'injected charge failure',
    );
    const pending = await fixture.repository.findByIdempotency('user-1', 'key-1');
    expect(pending?.status).toBe(PaymentStatus.SENT_TO_BILLER);
    expect(fixture.wallet.entries.filter((entry) => entry.type === 'CHARGE')).toHaveLength(0);
    expect((await fixture.wallet.getBalances('user-1')).held.toString()).toBe('102.50');

    failingCharge.mockRestore();
    await expect(
      fixture.service.applyBillerResult({
        reference: pending!.reference,
        outcome: 'CONFIRMED',
        source: 'RETRY',
      }),
    ).resolves.toBe('APPLIED');
    expect(fixture.wallet.entries.filter((entry) => entry.type === 'CHARGE')).toHaveLength(1);
    expect(
      (await fixture.repository.findByReference(pending!.reference))?.status,
    ).toBe(PaymentStatus.COMPLETED);
  });

  it('rolls back hold release and failure transitions together, then retries safely', async () => {
    const biller = new FakeBillerGateway({
      defaultPayResult: { outcome: 'REFUSED', reason: 'biller refusal' },
    });
    const fixture = await createFixture({ biller });
    const release = fixture.wallet.releaseHold.bind(fixture.wallet);
    const failingRelease = jest
      .spyOn(fixture.wallet, 'releaseHold')
      .mockImplementation(async (paymentId) => {
        await release(paymentId);
        throw new Error('injected release failure');
      });

    await expect(fixture.service.pay(payCommand())).rejects.toThrow(
      'injected release failure',
    );
    const pending = await fixture.repository.findByIdempotency('user-1', 'key-1');
    expect(pending?.status).toBe(PaymentStatus.SENT_TO_BILLER);
    expect(fixture.wallet.entries.filter((entry) => entry.type === 'RELEASE_HOLD')).toHaveLength(0);
    expect((await fixture.wallet.getBalances('user-1')).held.toString()).toBe('102.50');

    failingRelease.mockRestore();
    await fixture.service.applyBillerResult({
      reference: pending!.reference,
      outcome: 'REFUSED',
      source: 'RETRY',
    });
    expect(fixture.wallet.entries.filter((entry) => entry.type === 'RELEASE_HOLD')).toHaveLength(1);
    expect(
      (await fixture.repository.findByReference(pending!.reference))?.status,
    ).toBe(PaymentStatus.REFUNDED);
  });

  it('rolls back refund ledger and payment when approval audit fails', async () => {
    const fixture = await createFixture();
    const payment = await fixture.service.pay(payCommand());
    await fixture.service.requestRefund(
      payment.reference,
      'user-1',
      'Duplicate bill payment',
    );
    const record = fixture.audit.record.bind(fixture.audit);
    const failingAudit = jest
      .spyOn(fixture.audit, 'record')
      .mockImplementation(async (entry) => {
        await record(entry);
        if (entry.action === 'APPROVE_PAYMENT_REFUND') {
          throw new Error('injected audit failure');
        }
      });

    await expect(
      fixture.service.approveRefund(payment.reference, 'support-1'),
    ).rejects.toThrow('injected audit failure');
    expect(
      (await fixture.repository.findByReference(payment.reference))?.status,
    ).toBe(PaymentStatus.COMPLETED);
    expect(fixture.wallet.entries.filter((entry) => entry.type === 'REFUND')).toHaveLength(0);

    failingAudit.mockRestore();
    await fixture.service.approveRefund(payment.reference, 'support-1');
    expect(fixture.wallet.entries.filter((entry) => entry.type === 'REFUND')).toHaveLength(1);
  });

  it('completes a successful payment with charge, fee income and event', async () => {
    const fixture = await createFixture();

    const result = await fixture.service.pay(payCommand());

    expect(result.reference).toMatch(/^PL-20261218-[0-9A-F]{8}$/);
    expect(result.status).toBe(PaymentStatus.COMPLETED);
    expect(result.billAmount).toBe('100.00');
    expect(result.fee).toBe('2.50');
    expect(result.total).toBe('102.50');
    expect(result.message).toContain('completed');

    const balances = await fixture.wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('897.50');
    expect(balances.held.toString()).toBe('0.00');
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
      'HOLD',
      'CHARGE',
      'FEE_INCOME',
    ]);

    const stored = await fixture.repository.findByReference(
      result.reference,
    );
    expect(stored).not.toBeNull();
    expect(stored?.status).toBe(PaymentStatus.COMPLETED);
    expect(
      stored?.history.map((entry) => [entry.from, entry.to]),
    ).toEqual([
      [PaymentStatus.INITIATED, PaymentStatus.FUNDS_HELD],
      [PaymentStatus.FUNDS_HELD, PaymentStatus.SENT_TO_BILLER],
      [PaymentStatus.SENT_TO_BILLER, PaymentStatus.COMPLETED],
    ]);
    expect(stored?.pendingHistory).toHaveLength(0);

    expect(fixture.events.completed).toHaveLength(1);
    expect(fixture.events.completed[0]).toMatchObject({
      type: 'PaymentCompleted',
      paymentId: stored?.id,
      reference: result.reference,
      userId: 'user-1',
      billAmount: '100.00',
      fee: '2.50',
      channel: 'APP',
    });
    expect(fixture.events.failed).toHaveLength(0);
    expect(fixture.events.refunded).toHaveLength(0);
    expect(fixture.commission.credits).toHaveLength(0);

    expect(
      await fixture.query.countAttemptsSince('user-1', DAY_START),
    ).toBe(1);
    expect(
      (await fixture.query.sumSpentToday('user-1', DAY_START)).toString(),
    ).toBe('102.50');
    expect(
      await fixture.service.applyBillerResult({
        reference: result.reference,
        outcome: 'CONFIRMED',
        source: 'CALLBACK',
      }),
    ).toBe('IGNORED_DUPLICATE');
  });

  it('sends only billAmount to the biller, never the total', async () => {
    const fixture = await createFixture();

    const result = await fixture.service.pay(payCommand());

    expect(fixture.biller.payCalls).toHaveLength(1);
    expect(fixture.biller.payCalls[0].amount.toString()).toBe('100.00');
    expect(fixture.biller.payCalls[0].amount.toString()).not.toBe(
      result.total,
    );
    expect(fixture.biller.payCalls[0].reference).toBe(result.reference);
    expect(fixture.biller.payCalls[0].billerCode).toBe('ELECTROCO');
    expect(fixture.biller.payCalls[0].fields).toEqual({
      meterNumber: '12345',
    });
  });

  it('rejects when the wallet hold fails for insufficient funds', async () => {
    const fixture = await createFixture({ fundedAmount: '50.00' });

    const result = await fixture.service.pay(payCommand());

    expect(result.status).toBe(PaymentStatus.REJECTED);
    expect(result.message).toBe('Insufficient available balance');
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
    ]);
    expect(fixture.biller.payCalls).toHaveLength(0);
    expect(fixture.events.completed).toHaveLength(0);
    expect(fixture.events.failed).toHaveLength(0);

    const stored = await fixture.repository.findByReference(
      result.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.REJECTED);
    expect(stored?.history.at(-1)?.reason).toBe(
      'Insufficient available balance',
    );
  });

  it('rejects when fraud fails after the payment is created', async () => {
    const fixture = await createFixture();
    fixture.fraud.next({
      passed: false,
      rule: 'VELOCITY',
      reason: 'Too many payment attempts',
    });

    const result = await fixture.service.pay(payCommand());

    expect(result.status).toBe(PaymentStatus.REJECTED);
    expect(result.message).toContain('Too many payment attempts');
    expect(fixture.fraud.calls).toHaveLength(1);
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
    ]);
    expect(fixture.biller.payCalls).toHaveLength(0);
    expect(fixture.events.completed).toHaveLength(0);
    expect(fixture.events.failed).toHaveLength(0);

    const stored = await fixture.repository.findByReference(
      result.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.REJECTED);
    expect(stored?.history).toHaveLength(1);
    expect(stored?.history[0]).toMatchObject({
      from: PaymentStatus.INITIATED,
      to: PaymentStatus.REJECTED,
    });
  });

  it('throws BusinessRuleError when the catalog service is inactive', async () => {
    const fixture = await createFixture({
      catalog: new FakeCatalog([
        serviceDefinition({ serviceId: 'inactive-service', active: false }),
      ]),
    });

    await expect(
      fixture.service.pay(
        payCommand({ serviceId: 'inactive-service' }),
      ),
    ).rejects.toBeInstanceOf(BusinessRuleError);

    expect(
      await fixture.repository.findByIdempotency('user-1', 'key-1'),
    ).toBeNull();
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
    ]);
    expect(fixture.biller.payCalls).toHaveLength(0);
  });

  it('rejects when required customer input fields are missing', async () => {
    const fixture = await createFixture();

    const result = await fixture.service.pay(
      payCommand({ customerInputs: {} }),
    );

    expect(result.status).toBe(PaymentStatus.REJECTED);
    expect(result.message).toContain('meterNumber');
    expect(fixture.fraud.calls).toHaveLength(0);
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
    ]);
    expect(fixture.biller.payCalls).toHaveLength(0);

    const stored = await fixture.repository.findByReference(
      result.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.REJECTED);
  });

  it('treats an empty required customer input as missing', async () => {
    const fixture = await createFixture();

    const result = await fixture.service.pay(
      payCommand({ customerInputs: { meterNumber: '   ' } }),
    );

    expect(result.status).toBe(PaymentStatus.REJECTED);
    expect(result.message).toContain('meterNumber');
    expect(fixture.biller.payCalls).toHaveLength(0);
  });

  it('rejects bill amounts outside the service minimum and maximum', async () => {
    const fixture = await createFixture();

    const below = await fixture.service.pay(
      payCommand({
        billAmount: Money.of('4.99'),
        idempotencyKey: 'key-below',
      }),
    );
    const above = await fixture.service.pay(
      payCommand({
        billAmount: Money.of('10000.01'),
        idempotencyKey: 'key-above',
      }),
    );

    expect(below.status).toBe(PaymentStatus.REJECTED);
    expect(below.message).toContain('5.00');
    expect(above.status).toBe(PaymentStatus.REJECTED);
    expect(above.message).toContain('10000.00');
    expect(fixture.fraud.calls).toHaveLength(0);
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
    ]);
    expect(fixture.biller.payCalls).toHaveLength(0);
  });

  it('releases the hold and publishes only PaymentFailed after biller refusal', async () => {
    const fixture = await createFixture();
    fixture.biller.scriptPay({
      outcome: 'REFUSED',
      reason: 'Biller refused the payment',
    });

    const result = await fixture.service.pay(payCommand());

    expect(result.status).toBe(PaymentStatus.REFUNDED);
    expect(result.message).toContain('refused');
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
      'HOLD',
      'RELEASE_HOLD',
    ]);
    const balances = await fixture.wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('1000.00');
    expect(balances.held.toString()).toBe('0.00');

    const stored = await fixture.repository.findByReference(
      result.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.REFUNDED);
    expect(
      stored?.history.map((entry) => [entry.from, entry.to]),
    ).toEqual([
      [PaymentStatus.INITIATED, PaymentStatus.FUNDS_HELD],
      [PaymentStatus.FUNDS_HELD, PaymentStatus.SENT_TO_BILLER],
      [PaymentStatus.SENT_TO_BILLER, PaymentStatus.FAILED],
      [PaymentStatus.FAILED, PaymentStatus.REFUNDED],
    ]);
    expect(stored?.history.at(-1)?.reason).toBe(
      'Hold released after biller refusal',
    );

    expect(fixture.events.completed).toHaveLength(0);
    expect(fixture.events.refunded).toHaveLength(0);
    expect(fixture.events.failed).toHaveLength(1);
    expect(fixture.events.failed[0].type).toBe('PaymentFailed');
    expect(fixture.events.failed[0].reference).toBe(result.reference);
  });

  it('marks a timeout as UNKNOWN with funds still held and no event', async () => {
    const fixture = await createFixture();
    fixture.biller.scriptPay({ outcome: 'TIMEOUT' });

    const result = await fixture.service.pay(payCommand());

    expect(result.status).toBe(PaymentStatus.UNKNOWN);
    expect(result.message).toContain('being processed');
    const balances = await fixture.wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('897.50');
    expect(balances.held.toString()).toBe('102.50');
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
      'HOLD',
    ]);
    expect(fixture.events.completed).toHaveLength(0);
    expect(fixture.events.failed).toHaveLength(0);
    expect(fixture.events.refunded).toHaveLength(0);

    const stored = await fixture.repository.findByReference(
      result.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.UNKNOWN);
  });

  it('marks any gateway exception as UNKNOWN with funds still held', async () => {
    const fixture = await createFixture({
      gateway: gatewayWithPay(async () => {
        throw new Error('Biller connection reset');
      }),
    });

    const result = await fixture.service.pay(payCommand());

    expect(result.status).toBe(PaymentStatus.UNKNOWN);
    expect(result.message).toContain('being processed');
    const balances = await fixture.wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('897.50');
    expect(balances.held.toString()).toBe('102.50');
    expect(fixture.events.completed).toHaveLength(0);
    expect(fixture.events.failed).toHaveLength(0);
    expect(fixture.events.refunded).toHaveLength(0);
  });

  it('leaves an accepted async payment in SENT_TO_BILLER', async () => {
    const fixture = await createFixture();
    fixture.biller.scriptPay({ outcome: 'ACCEPTED_ASYNC' });

    const result = await fixture.service.pay(payCommand());

    expect(result.status).toBe(PaymentStatus.SENT_TO_BILLER);
    expect(result.message).toContain('being processed');
    const balances = await fixture.wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('897.50');
    expect(balances.held.toString()).toBe('102.50');
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
      'HOLD',
    ]);
    expect(fixture.events.completed).toHaveLength(0);
    expect(fixture.events.failed).toHaveLength(0);

    const stored = await fixture.repository.findByReference(
      result.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.SENT_TO_BILLER);
  });

  it('credits commission only for AGENT_TERMINAL payments with an agent', async () => {
    const fixture = await createFixture();

    const agentResult = await fixture.service.pay(
      payCommand({
        channel: 'AGENT_TERMINAL',
        agentUserId: 'agent-1',
        idempotencyKey: 'agent-key',
      }),
    );

    expect(agentResult.status).toBe(PaymentStatus.COMPLETED);
    expect(fixture.commission.credits).toHaveLength(1);
    const storedAgent = await fixture.repository.findByReference(
      agentResult.reference,
    );
    expect(fixture.commission.credits[0]).toMatchObject({
      agentUserId: 'agent-1',
      paymentId: storedAgent?.id,
    });
    expect(fixture.commission.credits[0].amount.toString()).toBe('1.00');
    expect(fixture.fee.commissionCalls).toHaveLength(1);
    expect(fixture.fee.commissionCalls[0].toString()).toBe('2.50');

    const appResult = await fixture.service.pay(
      payCommand({ idempotencyKey: 'app-key' }),
    );
    expect(appResult.status).toBe(PaymentStatus.COMPLETED);
    expect(fixture.commission.credits).toHaveLength(1);

    const agentWithoutId = await fixture.service.pay(
      payCommand({
        channel: 'AGENT_TERMINAL',
        idempotencyKey: 'agent-without-id',
      }),
    );
    expect(agentWithoutId.status).toBe(PaymentStatus.COMPLETED);
    expect(fixture.commission.credits).toHaveLength(1);
  });

  it('returns the same result for a sequential retry with the same idempotency key', async () => {
    const fixture = await createFixture();

    const first = await fixture.service.pay(payCommand());
    const second = await fixture.service.pay(payCommand());

    expect(second.reference).toBe(first.reference);
    expect(second.status).toBe(PaymentStatus.COMPLETED);
    expect(second.billAmount).toBe(first.billAmount);
    expect(second.fee).toBe(first.fee);
    expect(second.total).toBe(first.total);
    expect(
      await fixture.repository.countCreatedSince('user-1', DAY_START),
    ).toBe(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'HOLD'),
    ).toHaveLength(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'CHARGE'),
    ).toHaveLength(1);
    expect(fixture.wallet.entries).toHaveLength(4);
    expect(fixture.biller.payCalls).toHaveLength(1);
    expect(fixture.events.completed).toHaveLength(1);
  });

  it('keeps one payment, hold and charge for concurrent retries with the same key', async () => {
    const fixture = await createFixture();

    const results = await Promise.all([
      fixture.service.pay(payCommand()),
      fixture.service.pay(payCommand()),
    ]);

    expect(results[0].reference).toBe(results[1].reference);
    expect(
      await fixture.repository.countCreatedSince('user-1', DAY_START),
    ).toBe(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'HOLD'),
    ).toHaveLength(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'CHARGE'),
    ).toHaveLength(1);
    expect(fixture.biller.payCalls).toHaveLength(1);
    expect(fixture.events.completed).toHaveLength(1);
    const stored = await fixture.repository.findByReference(
      results[0].reference,
    );
    expect(stored?.status).toBe(PaymentStatus.COMPLETED);
  });

  it('throws IdempotencyConflictError when the same key has different details', async () => {
    const fixture = await createFixture();

    const first = await fixture.service.pay(payCommand());

    await expect(
      fixture.service.pay(
        payCommand({ billAmount: Money.of('200.00') }),
      ),
    ).rejects.toBeInstanceOf(IdempotencyConflictError);

    expect(
      await fixture.repository.countCreatedSince('user-1', DAY_START),
    ).toBe(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'HOLD'),
    ).toHaveLength(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'CHARGE'),
    ).toHaveLength(1);
    expect(fixture.biller.payCalls).toHaveLength(1);
    expect(fixture.events.completed).toHaveLength(1);
    expect(
      (await fixture.repository.findByReference(first.reference))?.status,
    ).toBe(PaymentStatus.COMPLETED);
  });

  it('handles two simultaneous CONFIRMED results with one charge and one duplicate audit', async () => {
    const fixture = await createFixture({
      catalog: new FakeCatalog([
        serviceDefinition({
          serviceId: 'topup-service',
          billerCode: 'TOPUPNET',
          requiredFields: [],
        }),
      ]),
      biller: new FakeBillerGateway({
        defaultPayResult: { outcome: 'ACCEPTED_ASYNC' },
      }),
    });

    const payment = await fixture.service.pay(
      payCommand({
        serviceId: 'topup-service',
        customerInputs: {},
      }),
    );
    expect(payment.status).toBe(PaymentStatus.SENT_TO_BILLER);

    const results = await Promise.all([
      fixture.service.applyBillerResult({
        reference: payment.reference,
        outcome: 'CONFIRMED',
        source: 'CALLBACK',
      }),
      fixture.service.applyBillerResult({
        reference: payment.reference,
        outcome: 'CONFIRMED',
        source: 'RETRY',
      }),
    ]);

    expect([...results].sort()).toEqual(['APPLIED', 'IGNORED_DUPLICATE']);
    const stored = await fixture.repository.findByReference(
      payment.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.COMPLETED);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'CHARGE'),
    ).toHaveLength(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'FEE_INCOME'),
    ).toHaveLength(1);
    expect(fixture.events.completed).toHaveLength(1);
    expect(fixture.events.failed).toHaveLength(0);
    expect(fixture.audit.entries).toHaveLength(1);
    expect(fixture.audit.entries[0]).toMatchObject({
      action: 'DUPLICATE_RESULT_IGNORED',
      entityType: 'Payment',
      entityId: stored?.id,
    });
    expect(['CALLBACK', 'RETRY']).toContain(
      fixture.audit.entries[0].details?.source,
    );
  });
});

describe('PaymentService.applyBillerResult', () => {
  it('completes an UNKNOWN payment when a RETRY result is CONFIRMED', async () => {
    const fixture = await createFixture();
    fixture.biller.scriptPay({ outcome: 'TIMEOUT' });
    const payment = await fixture.service.pay(payCommand());
    expect(payment.status).toBe(PaymentStatus.UNKNOWN);

    const outcome = await fixture.service.applyBillerResult({
      reference: payment.reference,
      outcome: 'CONFIRMED',
      source: 'RETRY',
    });

    expect(outcome).toBe('APPLIED');
    const stored = await fixture.repository.findByReference(
      payment.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.COMPLETED);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'HOLD'),
    ).toHaveLength(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'CHARGE'),
    ).toHaveLength(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'RELEASE_HOLD'),
    ).toHaveLength(0);
    const balances = await fixture.wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('897.50');
    expect(balances.held.toString()).toBe('0.00');
    expect(fixture.events.completed).toHaveLength(1);
    expect(fixture.events.failed).toHaveLength(0);
    expect(fixture.events.refunded).toHaveLength(0);
    expect(fixture.audit.entries).toHaveLength(0);

    const result = await fixture.service.getByReference(payment.reference);
    expect(result.status).toBe(PaymentStatus.COMPLETED);
  });

  it('refunds an UNKNOWN payment only when a SETTLEMENT result is REFUSED', async () => {
    const fixture = await createFixture();
    fixture.biller.scriptPay({ outcome: 'TIMEOUT' });
    const payment = await fixture.service.pay(payCommand());

    const outcome = await fixture.service.applyBillerResult({
      reference: payment.reference,
      outcome: 'REFUSED',
      source: 'SETTLEMENT',
      reason: 'Biller settlement refused',
    });

    expect(outcome).toBe('APPLIED');
    const stored = await fixture.repository.findByReference(
      payment.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.REFUNDED);
    expect(stored?.history.at(-1)?.reason).toBe(
      'Hold released after biller refusal',
    );
    expect(stored?.history.map((entry) => entry.to)).toEqual([
      PaymentStatus.FUNDS_HELD,
      PaymentStatus.SENT_TO_BILLER,
      PaymentStatus.UNKNOWN,
      PaymentStatus.FAILED,
      PaymentStatus.REFUNDED,
    ]);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'CHARGE'),
    ).toHaveLength(0);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'RELEASE_HOLD'),
    ).toHaveLength(1);
    const balances = await fixture.wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('1000.00');
    expect(balances.held.toString()).toBe('0.00');
    expect(fixture.events.failed).toHaveLength(1);
    expect(fixture.events.completed).toHaveLength(0);
    expect(fixture.events.refunded).toHaveLength(0);
    expect(fixture.audit.entries).toHaveLength(0);
  });

  it('ignores results for final or other states and audits the duplicate', async () => {
    const fixture = await createFixture();
    fixture.fraud.next({
      passed: false,
      rule: 'BLACKLIST',
      reason: 'Blocked customer',
    });
    const rejected = await fixture.service.pay(payCommand());

    const outcome = await fixture.service.applyBillerResult({
      reference: rejected.reference,
      outcome: 'CONFIRMED',
      source: 'CALLBACK',
    });

    expect(outcome).toBe('IGNORED_DUPLICATE');
    expect(fixture.events.completed).toHaveLength(0);
    expect(fixture.wallet.entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
    ]);
    expect(fixture.audit.entries).toHaveLength(1);
    expect(fixture.audit.entries[0]).toMatchObject({
      action: 'DUPLICATE_RESULT_IGNORED',
      entityId: (
        await fixture.repository.findByReference(rejected.reference)
      )?.id,
    });
    expect(fixture.audit.entries[0].details?.source).toBe('CALLBACK');
  });

  it('throws NotFoundError for an unknown reference', async () => {
    const fixture = await createFixture();

    await expect(
      fixture.service.applyBillerResult({
        reference: 'PL-20261218-DOESNOT00',
        outcome: 'CONFIRMED',
        source: 'CALLBACK',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      fixture.service.getByReference('PL-20261218-DOESNOT00'),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns the stored result from getByReference', async () => {
    const fixture = await createFixture();
    const result = await fixture.service.pay(payCommand());

    const fetched = await fixture.service.getByReference(
      result.reference,
    );

    expect(fetched.reference).toBe(result.reference);
    expect(fetched.status).toBe(PaymentStatus.COMPLETED);
    expect(fetched.total).toBe('102.50');
  });

  it('returns the winning result without repeating side effects when pay loses a compare-and-set race', async () => {
    let service: PaymentService | undefined;
    const gateway = gatewayWithPay(async (input) => {
      if (!service) {
        throw new Error('Service not ready');
      }
      await service.applyBillerResult({
        reference: input.reference,
        outcome: 'CONFIRMED',
        source: 'CALLBACK',
      });
      return { outcome: 'REFUSED', reason: 'Late refusal' };
    });
    const fixture = await createFixture({ gateway });
    service = fixture.service;

    const result = await fixture.service.pay(payCommand());

    expect(result.status).toBe(PaymentStatus.COMPLETED);
    const stored = await fixture.repository.findByReference(
      result.reference,
    );
    expect(stored?.status).toBe(PaymentStatus.COMPLETED);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'HOLD'),
    ).toHaveLength(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'CHARGE'),
    ).toHaveLength(1);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'RELEASE_HOLD'),
    ).toHaveLength(0);
    expect(
      fixture.wallet.entries.filter((entry) => entry.type === 'FEE_INCOME'),
    ).toHaveLength(1);
    expect(fixture.events.completed).toHaveLength(1);
    expect(fixture.events.failed).toHaveLength(0);
  });

  it('implements PaymentResultPort', async () => {
    const fixture = await createFixture();
    const paymentResultPort: PaymentResultPort = fixture.service;
    const result = await fixture.service.pay(payCommand());

    expect(
      await paymentResultPort.applyBillerResult({
        reference: result.reference,
        outcome: 'CONFIRMED',
        source: 'CALLBACK',
      }),
    ).toBe('IGNORED_DUPLICATE');
  });
});

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  AUDIT_QUERY_PORT,
  LEDGER_QUERY_PORT,
} from '../../src/shared/ports';
import {
  createUserWithWallet,
  resetDatabase,
  type TestUser,
} from './helpers';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeDb = testDatabaseUrl ? describe : describe.skip;

describeDb('Wallet API — PostgreSQL integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let customer: TestUser;
  let otherCustomer: TestUser;
  let agent: TestUser;
  let support: TestUser;
  let idempotencySequence = 0;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    idempotencySequence = 0;
    await resetDatabase(prisma);
    customer = await createUserWithWallet(prisma, {
      name: 'Wallet Customer',
      role: 'CUSTOMER',
    });
    otherCustomer = await createUserWithWallet(prisma, {
      name: 'Other Customer',
      role: 'CUSTOMER',
    });
    agent = await createUserWithWallet(prisma, { role: 'AGENT' });
    support = await createUserWithWallet(prisma, { role: 'SUPPORT' });
  });

  afterAll(async () => {
    await app.close();
  });

  function as(user: TestUser) {
    return { 'x-user-id': user.userId };
  }

  function nextKey(): string {
    idempotencySequence += 1;
    return `idem-${idempotencySequence}`;
  }

  function cardTopUp(amount: string, user = customer, key = nextKey()) {
    return request(app.getHttpServer())
      .post('/wallet/top-up')
      .set(as(user))
      .set('Idempotency-Key', key)
      .send({ amount });
  }

  it('provides the audit and ledger query ports', () => {
    expect(app.get(AUDIT_QUERY_PORT)).toBeDefined();
    expect(app.get(LEDGER_QUERY_PORT)).toBeDefined();
  });

  it('requires authentication for wallet endpoints', async () => {
    await request(app.getHttpServer()).get('/wallet').expect(401);
    await request(app.getHttpServer())
      .get('/wallet')
      .set('x-user-id', '99999999-9999-4999-8999-999999999999')
      .expect(401);
    await request(app.getHttpServer()).get('/wallet/transactions').expect(401);
    await request(app.getHttpServer())
      .post('/wallet/top-up')
      .send({ amount: '10.00' })
      .expect(401);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .send({ customerId: customer.userId, amount: '10.00' })
      .expect(401);
  });

  it('returns wallet balances computed from the ledger', async () => {
    await cardTopUp('50.00').expect(200);

    const response = await request(app.getHttpServer())
      .get('/wallet')
      .set(as(customer))
      .expect(200);

    expect(response.body).toEqual({
      availableBalance: '50.00',
      heldBalance: '0.00',
    });
  });

  it('tops up a customer wallet by simulated card and records a TOP_UP ledger entry and audit', async () => {
    const response = await cardTopUp('75.50').expect(200);

    expect(response.body).toEqual({
      availableBalance: '75.50',
      heldBalance: '0.00',
    });

    const entries = await prisma.ledgerEntry.findMany({
      where: { walletId: customer.walletId },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].type).toBe('TOP_UP');
    expect(entries[0].amount.toString()).toBe('75.5');

    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'Wallet', entityId: customer.walletId },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].actorUserId).toBe(customer.userId);
    expect(audits[0].what).toBe('TOP_UP_WALLET');
    expect(audits[0].details).toEqual({
      ledgerEntryId: entries[0].ledgerEntryId,
      idempotencyKey: 'idem-1',
    });
  });

  it('creates no ledger entry or audit when the simulated card is declined', async () => {
    const response = await request(app.getHttpServer())
      .post('/wallet/top-up')
      .set(as(customer))
      .set('Idempotency-Key', nextKey())
      .send({ amount: '40.00', simulateDecline: true })
      .expect(402);

    expect(response.body.code).toBe('PAYMENT_DECLINED');
    expect(await prisma.ledgerEntry.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);

    const wallet = await request(app.getHttpServer())
      .get('/wallet')
      .set(as(customer))
      .expect(200);
    expect(wallet.body).toEqual({
      availableBalance: '0.00',
      heldBalance: '0.00',
    });
  });

  it.each(['0', '0.00', '-10.00', '10.999', 'abc', '', undefined])(
    'rejects invalid top-up amount %s without side effects',
    async (amount) => {
      await request(app.getHttpServer())
        .post('/wallet/top-up')
        .set(as(customer))
        .set('Idempotency-Key', nextKey())
        .send({ amount })
        .expect(400);

      expect(await prisma.ledgerEntry.count()).toBe(0);
      expect(await prisma.auditLog.count()).toBe(0);
    },
  );

  it('rejects customer card top-up by non-customers or on behalf of another customer', async () => {
    await request(app.getHttpServer())
      .post('/wallet/top-up')
      .set(as(agent))
      .set('Idempotency-Key', nextKey())
      .send({ amount: '20.00' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/wallet/top-up')
      .set(as(customer))
      .set('Idempotency-Key', nextKey())
      .send({ amount: '20.00', userId: otherCustomer.userId })
      .expect(200);

    // The route must always credit the authenticated customer, never a supplied user id.
    expect(
      await prisma.ledgerEntry.count({ where: { walletId: otherCustomer.walletId } }),
    ).toBe(0);
    expect(
      await prisma.ledgerEntry.count({ where: { walletId: customer.walletId } }),
    ).toBe(1);
  });

  it('lets an agent record a cash top-up for a customer with the agent as audit actor', async () => {
    const response = await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', nextKey())
      .send({ customerId: customer.userId, amount: '120.00' })
      .expect(200);

    expect(response.body).toEqual({
      customerId: customer.userId,
      availableBalance: '120.00',
      heldBalance: '0.00',
    });

    const entries = await prisma.ledgerEntry.findMany({
      where: { walletId: customer.walletId },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].type).toBe('TOP_UP');
    expect(entries[0].amount.toString()).toBe('120');

    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'Wallet', entityId: customer.walletId },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].actorUserId).toBe(agent.userId);
  });

  it('accepts userId as an alias for customerId on agent top-up', async () => {
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', nextKey())
      .send({ userId: customer.userId, amount: '5.00' })
      .expect(200);
  });

  it('restricts agent top-up to agents targeting customers with valid ids', async () => {
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(customer))
      .set('Idempotency-Key', nextKey())
      .send({ customerId: otherCustomer.userId, amount: '5.00' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(support))
      .set('Idempotency-Key', nextKey())
      .send({ customerId: customer.userId, amount: '5.00' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', nextKey())
      .send({ customerId: agent.userId, amount: '5.00' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', nextKey())
      .send({ customerId: 'not-a-uuid', amount: '5.00' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', nextKey())
      .send({
        customerId: '99999999-9999-4999-8999-999999999999',
        amount: '5.00',
      })
      .expect(404);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', nextKey())
      .send({ customerId: customer.userId, amount: '0' })
      .expect(400);

    expect(await prisma.ledgerEntry.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it('requires an Idempotency-Key header for top-up endpoints', async () => {
    await request(app.getHttpServer())
      .post('/wallet/top-up')
      .set(as(customer))
      .send({ amount: '10.00' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .send({ customerId: customer.userId, amount: '10.00' })
      .expect(400);

    expect(await prisma.ledgerEntry.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it('treats a repeated card top-up key and amount as a no-op', async () => {
    const first = await cardTopUp('25.00', customer, 'repeat-key').expect(200);
    const second = await cardTopUp('25.00', customer, 'repeat-key').expect(200);

    expect(second.body).toEqual(first.body);
    const entries = await prisma.ledgerEntry.findMany({
      where: { walletId: customer.walletId },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].idempotencyKey).toBe('repeat-key');
    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'Wallet', entityId: customer.walletId },
    });
    expect(audits).toHaveLength(1);
  });

  it('returns 409 when a top-up key is reused with a different amount', async () => {
    await cardTopUp('25.00', customer, 'conflict-key').expect(200);

    const response = await cardTopUp('30.00', customer, 'conflict-key').expect(
      409,
    );

    expect(response.body.code).toBe('IDEMPOTENCY_CONFLICT');
    expect(await prisma.ledgerEntry.count()).toBe(1);
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it('scopes agent top-up idempotency keys to the target customer wallet', async () => {
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', 'agent-shared')
      .send({ customerId: customer.userId, amount: '10.00' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', 'agent-shared')
      .send({ customerId: otherCustomer.userId, amount: '20.00' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', 'agent-shared')
      .send({ customerId: customer.userId, amount: '10.00' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/agents/top-up')
      .set(as(agent))
      .set('Idempotency-Key', 'agent-shared')
      .send({ customerId: customer.userId, amount: '11.00' })
      .expect(409);

    expect(
      await prisma.ledgerEntry.count({
        where: { walletId: customer.walletId },
      }),
    ).toBe(1);
    expect(
      await prisma.ledgerEntry.count({
        where: { walletId: otherCustomer.walletId },
      }),
    ).toBe(1);
    expect(await prisma.auditLog.count()).toBe(2);
  });

  it('lists only the authenticated customer wallet transactions with pagination', async () => {
    await cardTopUp('10.00', customer).expect(200);
    await cardTopUp('20.00', customer).expect(200);
    await cardTopUp('30.00', customer).expect(200);
    await cardTopUp('99.00', otherCustomer).expect(200);

    const page1 = await request(app.getHttpServer())
      .get('/wallet/transactions?page=1&pageSize=2')
      .set(as(customer))
      .expect(200);

    expect(page1.body.page).toBe(1);
    expect(page1.body.pageSize).toBe(2);
    expect(page1.body.total).toBe(3);
    expect(page1.body.totalPages).toBe(2);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.items[0]).toMatchObject({
      type: 'TOP_UP',
      amount: '30.00',
      paymentId: null,
    });
    expect(typeof page1.body.items[0].ledgerEntryId).toBe('string');
    expect(typeof page1.body.items[0].createdAtUtc).toBe('string');

    const page2 = await request(app.getHttpServer())
      .get('/wallet/transactions?page=2&pageSize=2')
      .set(as(customer))
      .expect(200);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.items[0].amount).toBe('10.00');

    const limited = await request(app.getHttpServer())
      .get('/wallet/transactions?limit=1')
      .set(as(customer))
      .expect(200);
    expect(limited.body.page).toBe(1);
    expect(limited.body.pageSize).toBe(1);
    expect(limited.body.total).toBe(3);
    expect(limited.body.totalPages).toBe(3);

    const empty = await request(app.getHttpServer())
      .get('/wallet/transactions')
      .set(as(support))
      .expect(200);
    expect(empty.body).toEqual({
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
      totalPages: 0,
    });

    await request(app.getHttpServer())
      .get('/wallet/transactions?page=0')
      .set(as(customer))
      .expect(400);
    await request(app.getHttpServer())
      .get('/wallet/transactions?pageSize=-5')
      .set(as(customer))
      .expect(400);
  });
});

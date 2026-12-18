import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  createUserWithWallet,
  resetDatabase,
  type TestUser,
} from './helpers';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeDb = testDatabaseUrl ? describe : describe.skip;

describeDb('Users & verification API — PostgreSQL integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestUser;
  let support: TestUser;
  let customer: TestUser;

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
    await resetDatabase(prisma);
    admin = await createUserWithWallet(prisma, {
      name: 'Admin User',
      role: 'ADMIN',
    });
    support = await createUserWithWallet(prisma, {
      name: 'Support User',
      role: 'SUPPORT',
    });
    customer = await createUserWithWallet(prisma, {
      name: 'Existing Customer',
      role: 'CUSTOMER',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers a customer with BASIC verification and a wallet', async () => {
    const response = await request(app.getHttpServer())
      .post('/users/register')
      .send({
        fullName: 'New Customer',
        phone: '01011112222',
        email: 'new.customer@example.com',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      fullName: 'New Customer',
      phone: '01011112222',
      email: 'new.customer@example.com',
      role: 'CUSTOMER',
      verificationLevel: 'BASIC',
    });
    expect(typeof response.body.userId).toBe('string');

    const user = await prisma.user.findUniqueOrThrow({
      where: { userId: response.body.userId },
      include: { wallet: true },
    });
    expect(user.role).toBe('CUSTOMER');
    expect(user.verificationLevel).toBe('BASIC');
    expect(user.name).toBe('New Customer');
    expect(user.wallet).not.toBeNull();
  });

  it('allows registration without an email', async () => {
    const response = await request(app.getHttpServer())
      .post('/users/register')
      .send({ fullName: 'No Email Customer', phone: '01011113333' })
      .expect(201);

    expect(response.body.email).toBeNull();
    expect(response.body.verificationLevel).toBe('BASIC');
  });

  it('rejects duplicate phone numbers without creating a duplicate user', async () => {
    await request(app.getHttpServer())
      .post('/users/register')
      .send({ fullName: 'First', phone: '01011114444' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/users/register')
      .send({ fullName: 'Second', phone: '01011114444' })
      .expect(409);

    expect(
      await prisma.user.count({ where: { phone: '01011114444' } }),
    ).toBe(1);
  });

  it.each([
    ['missing fullName', { phone: '01011115555' }],
    ['blank fullName', { fullName: '   ', phone: '01011115555' }],
    ['missing phone', { fullName: 'Missing Phone' }],
    ['invalid phone', { fullName: 'Bad Phone', phone: 'not-a-phone' }],
    ['invalid email', { fullName: 'Bad Email', phone: '01011115555', email: 'nope' }],
  ])('rejects invalid registration data: %s', async (_label, body) => {
    await request(app.getHttpServer())
      .post('/users/register')
      .send(body)
      .expect(400);

    expect(await prisma.user.count()).toBe(3);
  });

  it('upgrades a customer from BASIC to VERIFIED as an admin and audits it', async () => {
    const response = await request(app.getHttpServer())
      .post(`/admin/users/${customer.userId}/verify`)
      .set('x-user-id', admin.userId)
      .send({ reason: 'Documents checked' })
      .expect(200);

    expect(response.body).toMatchObject({
      userId: customer.userId,
      verificationLevel: 'VERIFIED',
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { userId: customer.userId },
    });
    expect(user.verificationLevel).toBe('VERIFIED');

    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'USER', entityId: customer.userId },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorUserId: admin.userId,
      why: 'Documents checked',
      entityType: 'USER',
      entityId: customer.userId,
    });
    expect(audits[0].what.startsWith('VERIFY_CUSTOMER')).toBe(true);
    expect(audits[0].whenUtc).toBeInstanceOf(Date);
  });

  it('rejects verification attempts without an authenticated admin', async () => {
    await request(app.getHttpServer())
      .post(`/admin/users/${customer.userId}/verify`)
      .expect(401);

    await request(app.getHttpServer())
      .post(`/admin/users/${customer.userId}/verify`)
      .set('x-user-id', customer.userId)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/admin/users/${customer.userId}/verify`)
      .set('x-user-id', support.userId)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/admin/users/${customer.userId}/verify`)
      .set('x-user-id', '99999999-9999-4999-8999-999999999999')
      .expect(401);

    const user = await prisma.user.findUniqueOrThrow({
      where: { userId: customer.userId },
    });
    expect(user.verificationLevel).toBe('BASIC');
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it('returns not found for an unknown customer and bad request for a malformed id', async () => {
    await request(app.getHttpServer())
      .post('/admin/users/99999999-9999-4999-8999-999999999999/verify')
      .set('x-user-id', admin.userId)
      .expect(404);

    await request(app.getHttpServer())
      .post('/admin/users/not-a-uuid/verify')
      .set('x-user-id', admin.userId)
      .expect(400);
  });
});

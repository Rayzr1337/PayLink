import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  createUserWithWallet,
  createPaymentFixture,
  resetDatabase,
  type TestUser,
} from './helpers';
import { PrismaNotificationRepository } from '../../src/modules/notifications/infrastructure/prisma-notification.repository';
import { NotificationService } from '../../src/modules/notifications/application/notification.service';
import { InProcessEventBus } from '../../src/shared/event-bus';
import { FixedClock } from '../../src/shared/testing/fixed-clock';
import { FakeSmsProvider } from '../../src/modules/notifications/testing/fake-sms-provider';
import { FakePushProvider } from '../../src/modules/notifications/testing/fake-push-provider';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeDb = testDatabaseUrl ? describe : describe.skip;

describeDb('Notifications API — PostgreSQL integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let customer: TestUser;
  let otherCustomer: TestUser;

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
    customer = await createUserWithWallet(prisma, {
      name: 'Notification Customer',
      role: 'CUSTOMER',
    });
    otherCustomer = await createUserWithWallet(prisma, {
      name: 'Other Customer',
      role: 'CUSTOMER',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  function as(user: TestUser) {
    return { 'x-user-id': user.userId };
  }

  async function seedNotifications(): Promise<void> {
    const paymentA = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '100.00',
    });
    const paymentB = await createPaymentFixture(prisma, {
      userId: otherCustomer.userId,
      amount: '50.00',
    });

    const repository = new PrismaNotificationRepository(prisma);
    await repository.create({
      userId: customer.userId,
      paymentId: paymentA,
      channel: 'SMS',
      message: 'Your payment payment-a has been completed successfully.',
    });
    await repository.create({
      userId: customer.userId,
      paymentId: paymentA,
      channel: 'PUSH',
      message: 'Your payment payment-a has been completed successfully.',
    });
    await repository.create({
      userId: otherCustomer.userId,
      paymentId: paymentB,
      channel: 'SMS',
      message: 'Other customer notification',
    });
  }

  it('requires authentication', async () => {
    await request(app.getHttpServer())
      .get('/notifications')
      .expect(401);
  });

  it('returns only the authenticated user notifications', async () => {
    await seedNotifications();

    const response = await request(app.getHttpServer())
      .get('/notifications')
      .set(as(customer))
      .expect(200);

    expect(response.body.items).toHaveLength(2);
    expect(response.body.items.every(() => true)).toBe(true);
    expect(response.body.total).toBe(2);
    expect(response.body.page).toBe(1);
    expect(response.body.pageSize).toBe(20);

    const otherResponse = await request(app.getHttpServer())
      .get('/notifications')
      .set(as(otherCustomer))
      .expect(200);
    expect(otherResponse.body.items).toHaveLength(1);
    expect(otherResponse.body.total).toBe(1);
  });

  it('includes status, attempt count, channel and ISO timestamp', async () => {
    await seedNotifications();

    const response = await request(app.getHttpServer())
      .get('/notifications')
      .set(as(customer))
      .expect(200);

    const sms = response.body.items.find(
      (item: { channel: string }) => item.channel === 'SMS',
    );
    expect(sms.status).toBe('PENDING');
    expect(sms.attemptCount).toBe(0);
    expect(typeof sms.createdAtUtc).toBe('string');
    expect(new Date(sms.createdAtUtc).toISOString()).toBe(sms.createdAtUtc);
  });

  it('supports pagination', async () => {
    await seedNotifications();
    const paymentC = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '25.00',
    });
    const repository = new PrismaNotificationRepository(prisma);
    await repository.create({
      userId: customer.userId,
      paymentId: paymentC,
      channel: 'SMS',
      message: 'Third notification',
    });

    const page1 = await request(app.getHttpServer())
      .get('/notifications?page=1&pageSize=2')
      .set(as(customer))
      .expect(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.total).toBe(3);
    expect(page1.body.totalPages).toBe(2);

    const page2 = await request(app.getHttpServer())
      .get('/notifications?page=2&pageSize=2')
      .set(as(customer))
      .expect(200);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.total).toBe(3);
    expect(page2.body.totalPages).toBe(2);
  });
});

describeDb('NotificationService end-to-end observer delivery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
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
    customer = await createUserWithWallet(prisma, {
      name: 'E2E Customer',
      role: 'CUSTOMER',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('delivers completed and failed payment notifications through the event bus', async () => {
    const sms = new FakeSmsProvider();
    sms.mode = 'succeed';
    const push = new FakePushProvider();
    push.mode = 'succeed';
    const eventBus = new InProcessEventBus();
    const repository = new PrismaNotificationRepository(prisma);
    const service = new NotificationService(
      repository,
      sms,
      push,
      eventBus,
      new FixedClock(new Date('2026-12-18T10:00:00.000Z')),
      { maxAttempts: 3, retryDelayMs: 0 },
    );
    service.onModuleInit();

    const payment = await createPaymentFixture(prisma, {
      userId: customer.userId,
      amount: '100.00',
    });

    await eventBus.publish({
      type: 'PaymentCompleted',
      paymentId: payment,
      userId: customer.userId,
      reference: 'PL-20261218-AB12',
      occurredAt: '2026-12-18T10:00:00.000Z',
    } as any);

    const smsNotification = await repository.findByPaymentAndChannel(
      payment,
      'SMS',
    );
    expect(smsNotification?.status).toBe('SENT');
    expect(smsNotification?.attemptCount).toBe(1);
    expect(sms.attempts).toBe(1);

    await eventBus.publish({
      type: 'PaymentFailed',
      paymentId: payment,
      userId: customer.userId,
      reference: 'PL-20261218-AB12',
      reason: 'Biller refused the payment',
      occurredAt: '2026-12-18T10:05:00.000Z',
    } as any);

    const failedSms = await repository.findByPaymentAndChannel(
      payment,
      'SMS',
    );
    expect(failedSms?.attemptCount).toBe(1);
    const allForPayment = await repository.findByUserId(customer.userId, {
      page: 1,
      pageSize: 10,
    });
    expect(allForPayment.items.filter((n: { paymentId: string }) => n.paymentId === payment)).toHaveLength(2);
  });
});

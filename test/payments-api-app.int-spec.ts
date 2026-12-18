import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createMockBillersApp } from '../mock-billers/src/app';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { BILLER_CONFIG } from '../src/shared/config/biller.config';
import { Money } from '../src/shared/money';
import { WALLET_PORT, type WalletPort } from '../src/shared/ports';

const SYSTEM_USER_ID = '00000000-0000-4000-8000-000000000001';

describe('Payments API through AppModule (PostgreSQL)', () => {
  let app: INestApplication<App>;
  let mockServer: http.Server;
  let mockBaseUrl: string;
  let prisma: PrismaService;
  let userId: string;
  let billerId: string;
  let billerCreated = false;
  let billerWasActive: boolean | undefined;
  let serviceId: string;
  let feeRuleId: string | undefined;
  let systemUserCreated = false;
  let systemWalletCreated = false;
  let limitConfigCreated = false;

  beforeAll(async () => {
    const { app: mockExpress } = createMockBillersApp({
      defaultElectroCoDue: '10.00',
      callbackDelayMs: 0,
    });
    mockServer = await new Promise<http.Server>((resolve) => {
      const server = mockExpress.listen(0, '127.0.0.1', () => resolve(server));
    });
    const address = mockServer.address() as AddressInfo;
    mockBaseUrl = `http://127.0.0.1:${address.port}`;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(BILLER_CONFIG)
      .useValue({
        baseUrl: mockBaseUrl,
        callbackBaseUrl: 'http://127.0.0.1:3000',
        timeoutMs: 1000,
        electroCoApiVersion: 'v1',
        electroCoV2Secret: 'integration-test-secret',
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    billerCreated = false;
    billerWasActive = undefined;
    feeRuleId = undefined;
    systemUserCreated = false;
    systemWalletCreated = false;
    limitConfigCreated = false;

    let systemUser = await prisma.user.findUnique({
      where: { userId: SYSTEM_USER_ID },
      include: { wallet: true },
    });
    if (!systemUser) {
      systemUser = await prisma.user.create({
        data: {
          userId: SYSTEM_USER_ID,
          name: 'PayLink Test System',
          phone: `+${randomUUID().replace(/-/g, '').slice(0, 15)}`,
          role: 'ADMIN',
          wallet: { create: {} },
        },
        include: { wallet: true },
      });
      systemUserCreated = true;
      systemWalletCreated = true;
    } else if (!systemUser.wallet) {
      await prisma.wallet.create({ data: { userId: SYSTEM_USER_ID } });
      systemWalletCreated = true;
    }

    const existingBiller = await prisma.biller.findUnique({
      where: { name: 'ElectroCo' },
    });
    if (existingBiller) {
      billerId = existingBiller.billerId;
      billerWasActive = existingBiller.active;
      if (!existingBiller.active) {
        await prisma.biller.update({
          where: { billerId },
          data: { active: true },
        });
      }
    } else {
      const biller = await prisma.biller.create({
        data: { name: 'ElectroCo', active: true },
      });
      billerId = biller.billerId;
      billerCreated = true;
    }

    const service = await prisma.billerService.create({
      data: {
        billerId,
        name: `Payments E2E ${randomUUID()}`,
        requiredInputFields: ['meterNumber'],
        minAmount: '5.00',
        maxAmount: '10000.00',
        active: true,
      },
    });
    serviceId = service.billerServiceId;

    const existingFeeRule = await prisma.feeRule.findFirst({
      where: { billerId },
    });
    if (!existingFeeRule) {
      const feeRule = await prisma.feeRule.create({
        data: {
          billerId,
          type: 'FIXED',
          value: '1.00',
          minFee: '0.00',
          startAtUtc: new Date('1970-01-01T00:00:00.000Z'),
        },
      });
      feeRuleId = feeRule.feeRuleId;
    }

    const limitConfig = await prisma.limitConfig.findUnique({
      where: { verificationLevel: 'BASIC' },
    });
    if (!limitConfig) {
      await prisma.limitConfig.create({
        data: {
          verificationLevel: 'BASIC',
          dailyLimit: '5000.00',
          minSinglePayment: '5.00',
          maxSinglePayment: '10000.00',
        },
      });
      limitConfigCreated = true;
    }

    const user = await prisma.user.create({
      data: {
        name: 'Payments API E2E Customer',
        phone: `+${randomUUID().replace(/-/g, '').slice(0, 15)}`,
        role: 'CUSTOMER',
        verificationLevel: 'BASIC',
        wallet: { create: {} },
      },
    });
    userId = user.userId;
  });

  afterEach(async () => {
    const payments = await prisma.payment.findMany({
      where: { userId },
      select: { paymentId: true },
    });
    const paymentIds = payments.map((payment) => payment.paymentId);
    const wallet = await prisma.wallet.findUnique({ where: { userId } });
    const ledgerEntries = await prisma.ledgerEntry.findMany({
      where: {
        OR: [
          { paymentId: { in: paymentIds } },
          ...(wallet ? [{ walletId: wallet.walletId }] : []),
        ],
      },
      select: { ledgerEntryId: true },
    });
    const ledgerEntryIds = ledgerEntries.map(
      (entry) => entry.ledgerEntryId,
    );

    await prisma.notification.deleteMany({ where: { userId } });
    await prisma.refundRequest.deleteMany({
      where: { paymentId: { in: paymentIds } },
    });
    await prisma.paymentStatusHistory.deleteMany({
      where: { paymentId: { in: paymentIds } },
    });
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: userId },
          { entityType: 'Payment', entityId: { in: paymentIds } },
          { ledgerEntryId: { in: ledgerEntryIds } },
        ],
      },
    });
    await prisma.ledgerEntry.deleteMany({
      where: { ledgerEntryId: { in: ledgerEntryIds } },
    });
    await prisma.payment.deleteMany({ where: { paymentId: { in: paymentIds } } });
    if (wallet) {
      await prisma.wallet.delete({ where: { walletId: wallet.walletId } });
    }
    await prisma.user.delete({ where: { userId } });
    await prisma.billerService.delete({ where: { billerServiceId: serviceId } });
    if (feeRuleId) {
      await prisma.feeRule.delete({ where: { feeRuleId } });
    }
    if (billerCreated) {
      await prisma.biller.delete({ where: { billerId } });
    } else if (billerWasActive === false) {
      await prisma.biller.update({
        where: { billerId },
        data: { active: false },
      });
    }
    if (limitConfigCreated) {
      await prisma.limitConfig.delete({
        where: { verificationLevel: 'BASIC' },
      });
    }
    if (systemWalletCreated) {
      await prisma.wallet.delete({ where: { userId: SYSTEM_USER_ID } });
    }
    if (systemUserCreated) {
      await prisma.user.delete({ where: { userId: SYSTEM_USER_ID } });
    }
  });

  afterAll(async () => {
    await app.close();
    mockServer.closeAllConnections?.();
    await new Promise<void>((resolve, reject) =>
      mockServer.close((error) => (error ? reject(error) : resolve())),
    );
  });

  it('inquires, creates a completed payment, replays idempotently, and reads the owner payment', async () => {
    const wallet = app.get<WalletPort>(WALLET_PORT);
    const inquiry = await request(app.getHttpServer())
      .post('/payments/inquiry')
      .set('x-user-id', userId)
      .send({
        serviceId,
        customerInputs: { meterNumber: 'E2E-METER-1' },
      })
      .expect(200);

    expect(inquiry.body.billAmount).toBe('10.00');
    const total = Money.of(inquiry.body.total as string);
    await wallet.topUp({
      userId,
      amount: total.add(Money.of('10.00')),
      source: 'CARD',
      actorId: userId,
      idempotencyKey: 'payments-api-e2e-topup',
    });

    const input = {
      serviceId,
      customerInputs: { meterNumber: 'E2E-METER-1' },
      billAmount: inquiry.body.billAmount as string,
    };
    const created = await request(app.getHttpServer())
      .post('/payments')
      .set('x-user-id', userId)
      .set('Idempotency-Key', 'payments-api-e2e-create')
      .send(input)
      .expect(201);
    expect(created.body.status).toBe('COMPLETED');

    const replay = await request(app.getHttpServer())
      .post('/payments')
      .set('x-user-id', userId)
      .set('Idempotency-Key', 'payments-api-e2e-create')
      .send(input)
      .expect(200);
    expect(replay.body.reference).toBe(created.body.reference);

    const owned = await request(app.getHttpServer())
      .get(`/payments/${created.body.reference as string}`)
      .set('x-user-id', userId)
      .expect(200);
    expect(owned.body.status).toBe('COMPLETED');
  });
});

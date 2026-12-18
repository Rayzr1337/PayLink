import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Reconciliation API wiring (PostgreSQL)', () => {
  let app: import('@nestjs/common').INestApplication<App>;
  let prisma: PrismaService;
  let billerId: string;
  let billerCode: string;
  let reportId: string | undefined;
  let adminUserId: string;
  let customerUserId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    reportId = undefined;
    const suffix = randomUUID();
    const biller = await prisma.biller.create({
      data: { name: `E2E-${suffix}`, active: true },
    });
    billerId = biller.billerId;
    billerCode = biller.name.toUpperCase();

    const admin = await prisma.user.create({
      data: {
        name: 'Reconciliation E2E Admin',
        phone: `+${suffix.replace(/-/g, '').slice(0, 15)}`,
        role: 'ADMIN',
      },
    });
    adminUserId = admin.userId;

    const customer = await prisma.user.create({
      data: {
        name: 'Reconciliation E2E Customer',
        phone: `+${randomUUID().replace(/-/g, '').slice(0, 15)}`,
        role: 'CUSTOMER',
      },
    });
    customerUserId = customer.userId;
  });

  afterEach(async () => {
    if (reportId) {
      await prisma.reconciliationDifference.deleteMany({
        where: { reportId },
      });
      await prisma.settlementRecord.deleteMany({ where: { reportId } });
      await prisma.auditLog.deleteMany({
        where: { entityType: 'ReconciliationReport', entityId: reportId },
      });
      await prisma.reconciliationReport.deleteMany({ where: { reportId } });
    }
    await prisma.user.deleteMany({
      where: { userId: { in: [adminUserId, customerUserId] } },
    });
    await prisma.biller.deleteMany({ where: { billerId } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('processes a settlement through real providers and authorizes from x-user-id identity', async () => {
    const csv = [
      'reference,billerCode,amount,status,paidAt',
      `PL-20261218-E2E00001,${billerCode},10.00,PAID,2026-12-18T10:00:00.000Z`,
    ].join('\n');

    const response = await request(app.getHttpServer())
      .post('/admin/reconciliation/settlement-files')
      .set('x-user-id', adminUserId)
      .send({ billerCode, date: '2026-12-18', csv })
      .expect(201);

    reportId = response.body.reportId as string;
    expect(response.body.billerId).toBe(billerId);
    expect(response.body.records).toHaveLength(1);
    expect(response.body.differences).toHaveLength(1);

    await request(app.getHttpServer())
      .post('/admin/reconciliation/settlement-files')
      .set('x-user-id', customerUserId)
      .set('x-user-role', 'ADMIN')
      .send({ billerCode, date: '2026-12-18', csv })
      .expect(403);
  });
});

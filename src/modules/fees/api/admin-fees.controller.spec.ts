import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Money } from '../../../shared/money';
import { AUDIT_PORT } from '../../../shared/ports';
import { InMemoryAudit } from '../../../shared/testing/in-memory-audit';
import {
  FEE_RULE_REPOSITORY,
  type FeeRuleData,
  type LimitConfigData,
} from '../application/fee-rule.repository';
import { InMemoryFeeRuleRepository } from '../testing/in-memory-fee-rule.repository';
import { AdminFeesController } from './admin-fees.controller';
import { AdminFeesService } from './admin-fees.service';
import { AdminRoleGuard } from './admin-role.guard';
import { FeesDomainExceptionFilter } from './fees-domain-exception.filter';

function createInitialRules(): FeeRuleData[] {
  return [
    {
      feeRuleId: 'rule-electroco',
      billerId: 'biller-electroco',
      billerServiceId: null,
      billerName: 'ElectroCo',
      type: 'FIXED',
      amount: Money.of('2.50'),
      minFee: Money.of('0.00'),
      startAtUtc: new Date('1970-01-01T00:00:00.000Z'),
      endAtUtc: null,
      tiers: [],
    },
  ];
}

function createInitialLimits(): LimitConfigData[] {
  return [
    {
      limitConfigId: 'limit-basic',
      verificationLevel: 'BASIC',
      dailyLimit: Money.of('5000.00'),
      minSinglePayment: Money.of('5.00'),
      maxSinglePayment: Money.of('10000.00'),
    },
  ];
}

describe('AdminFeesController', () => {
  const adminId = '00000000-0000-4000-8000-000000000002';
  let app: INestApplication<App>;
  let audit: InMemoryAudit;
  let repository: InMemoryFeeRuleRepository;

  beforeEach(async () => {
    audit = new InMemoryAudit();
    repository = new InMemoryFeeRuleRepository(
      createInitialRules(),
      createInitialLimits(),
    );

    const moduleRef = await Test.createTestingModule({
      controllers: [AdminFeesController],
      providers: [
        AdminFeesService,
        AdminRoleGuard,
        FeesDomainExceptionFilter,
        { provide: FEE_RULE_REPOSITORY, useValue: repository },
        { provide: AUDIT_PORT, useValue: audit },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET /admin/fee-rules', () => {
    it('allows ADMIN and returns fee rules', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/fee-rules')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(1);
    });

    it.each(['CUSTOMER', 'AGENT', 'SUPPORT'])(
      'rejects non-ADMIN role %s with 403',
      async (role) => {
        await request(app.getHttpServer())
          .get('/admin/fee-rules')
          .set('x-user-id', 'user-1')
          .set('x-user-role', role)
          .expect(403);
      },
    );

    it('rejects missing role/user headers with 403', async () => {
      await request(app.getHttpServer()).get('/admin/fee-rules').expect(403);
    });
  });

  describe('PUT /admin/fee-rules', () => {
    const validPayload = {
      feeRuleId: 'rule-electroco',
      type: 'FIXED',
      value: '3.50',
      minFee: '0.00',
      startAtUtc: '2026-12-18T00:00:00.000Z',
      endAtUtc: '2026-12-31T00:00:00.000Z',
      reason: 'Updated tariff',
    };

    it('updates fee rule and calls AuditPort.record for ADMIN', async () => {
      const res = await request(app.getHttpServer())
        .put('/admin/fee-rules')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .send(validPayload)
        .expect(200);

      expect(res.body.value).toBe('3.50');
      expect(audit.entries).toHaveLength(1);
      expect(audit.entries[0]).toMatchObject({
        actor: adminId,
        action: 'UPDATE_FEE_RULE',
        entityType: 'FeeRule',
        entityId: 'rule-electroco',
        reason: 'Updated tariff',
      });
    });

    it.each(['CUSTOMER', 'AGENT', 'SUPPORT'])(
      'rejects %s with 403 and writes no audit entry',
      async (role) => {
        await request(app.getHttpServer())
          .put('/admin/fee-rules')
          .set('x-user-id', 'user-1')
          .set('x-user-role', role)
          .send(validPayload)
          .expect(403);

        expect(audit.entries).toHaveLength(0);
      },
    );

    it('rejects missing reason with 422', async () => {
      const { reason: _omitted, ...withoutReason } = validPayload;

      await request(app.getHttpServer())
        .put('/admin/fee-rules')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .send(withoutReason)
        .expect(422);

      expect(audit.entries).toHaveLength(0);
    });

    it('rejects empty/whitespace reason with 422', async () => {
      await request(app.getHttpServer())
        .put('/admin/fee-rules')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .send({ ...validPayload, reason: '   ' })
        .expect(422);

      expect(audit.entries).toHaveLength(0);
    });

    it('rejects startAtUtc after endAtUtc with 422', async () => {
      await request(app.getHttpServer())
        .put('/admin/fee-rules')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .send({
          ...validPayload,
          startAtUtc: '2026-12-20T00:00:00.000Z',
          endAtUtc: '2026-12-18T00:00:00.000Z',
        })
        .expect(422);

      expect(audit.entries).toHaveLength(0);
    });

    it('rejects invalid DTO payload (negative value / invalid type) with 422', async () => {
      await request(app.getHttpServer())
        .put('/admin/fee-rules')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .send({
          ...validPayload,
          type: 'INVALID_TYPE',
          value: '-1.00',
        })
        .expect(422);

      expect(audit.entries).toHaveLength(0);
    });
  });

  describe('GET /admin/limits', () => {
    it('allows ADMIN and returns limit configs', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/limits')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(1);
    });

    it('rejects SUPPORT role with 403', async () => {
      await request(app.getHttpServer())
        .get('/admin/limits')
        .set('x-user-id', 'support-1')
        .set('x-user-role', 'SUPPORT')
        .expect(403);
    });
  });

  describe('PUT /admin/limits', () => {
    const validLimitsPayload = {
      verificationLevel: 'BASIC',
      dailyLimit: '6000.00',
      minSinglePayment: '10.00',
      maxSinglePayment: '9000.00',
      reason: 'Adjusted basic tier limits',
    };

    it('updates limits and calls AuditPort.record for ADMIN', async () => {
      const res = await request(app.getHttpServer())
        .put('/admin/limits')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .send(validLimitsPayload)
        .expect(200);

      expect(res.body.dailyLimit).toBe('6000.00');
      expect(audit.entries).toHaveLength(1);
      expect(audit.entries[0]).toMatchObject({
        actor: adminId,
        action: 'UPDATE_LIMIT_CONFIG',
        entityType: 'LimitConfig',
        entityId: 'limit-basic',
        reason: 'Adjusted basic tier limits',
      });
    });

    it('rejects non-ADMIN role with 403', async () => {
      await request(app.getHttpServer())
        .put('/admin/limits')
        .set('x-user-id', 'cust-1')
        .set('x-user-role', 'CUSTOMER')
        .send(validLimitsPayload)
        .expect(403);

      expect(audit.entries).toHaveLength(0);
    });

    it('rejects missing or empty reason with 422', async () => {
      await request(app.getHttpServer())
        .put('/admin/limits')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .send({ ...validLimitsPayload, reason: '' })
        .expect(422);

      expect(audit.entries).toHaveLength(0);
    });

    it('rejects minSinglePayment greater than maxSinglePayment with 422', async () => {
      await request(app.getHttpServer())
        .put('/admin/limits')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .send({
          ...validLimitsPayload,
          minSinglePayment: '10001.00',
          maxSinglePayment: '10000.00',
        })
        .expect(422);

      expect(audit.entries).toHaveLength(0);
    });

    it('rejects invalid DTO (non-numeric dailyLimit / unknown verificationLevel) with 422', async () => {
      await request(app.getHttpServer())
        .put('/admin/limits')
        .set('x-user-id', adminId)
        .set('x-user-role', 'ADMIN')
        .send({
          ...validLimitsPayload,
          verificationLevel: 'GOLD',
          dailyLimit: 'not-a-number',
        })
        .expect(422);

      expect(audit.entries).toHaveLength(0);
    });
  });
});

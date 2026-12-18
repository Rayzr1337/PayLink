import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { BusinessRuleError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { AUDIT_PORT } from '../../../shared/ports';
import { InMemoryAudit } from '../../../shared/testing/in-memory-audit';
import {
  FEE_RULE_REPOSITORY,
  type FeeRuleData,
} from '../application/fee-rule.repository';
import { InMemoryFeeRuleRepository } from '../testing/in-memory-fee-rule.repository';
import { AdminFeesController } from './admin-fees.controller';
import { AdminFeesService } from './admin-fees.service';
import { AdminRoleGuard } from './admin-role.guard';
import { FeesDomainExceptionFilter } from './fees-domain-exception.filter';

function createInitialRules(): FeeRuleData[] {
  const epoch = new Date('1970-01-01T00:00:00.000Z');
  return [
    {
      feeRuleId: 'rule-topupnet',
      billerId: 'biller-topupnet',
      billerServiceId: null,
      billerName: 'TopUpNet',
      type: 'PERCENTAGE',
      percentage: '1.50',
      minFee: Money.of('1.00'),
      startAtUtc: epoch,
      endAtUtc: null,
      tiers: [],
    },
    {
      feeRuleId: 'rule-netco',
      billerId: 'biller-netco',
      billerServiceId: null,
      billerName: 'NetCo',
      type: 'TIERED',
      minFee: Money.of('0.00'),
      startAtUtc: epoch,
      endAtUtc: null,
      tiers: [
        { upToAmount: Money.of('200.00'), fee: Money.of('2.00') },
        { upToAmount: null, fee: Money.of('4.00') },
      ],
    },
    {
      feeRuleId: 'rule-promo',
      billerId: 'biller-electroco',
      billerServiceId: null,
      billerName: 'ElectroCo',
      type: 'PROMOTION',
      minFee: Money.of('0.00'),
      startAtUtc: new Date('2026-12-18T00:00:00.000Z'),
      endAtUtc: new Date('2026-12-19T00:00:00.000Z'),
      tiers: [],
    },
  ];
}

describe('AdminFeesService PUT fee-rule variants', () => {
  const actorId = '00000000-0000-4000-8000-000000000002';
  let repo: InMemoryFeeRuleRepository;
  let audit: InMemoryAudit;
  let service: AdminFeesService;
  let app: INestApplication<App>;

  beforeEach(async () => {
    repo = new InMemoryFeeRuleRepository(createInitialRules());
    audit = new InMemoryAudit();
    service = new AdminFeesService(repo, audit);

    const moduleRef = await Test.createTestingModule({
      controllers: [AdminFeesController],
      providers: [
        AdminFeesService,
        AdminRoleGuard,
        FeesDomainExceptionFilter,
        { provide: FEE_RULE_REPOSITORY, useValue: repo },
        { provide: AUDIT_PORT, useValue: audit },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('accepts a valid PERCENTAGE update, persists percentage points and minFee, and records audit', async () => {
    const updated = await service.updateFeeRule(actorId, {
      feeRuleId: 'rule-topupnet',
      type: 'PERCENTAGE',
      value: '2.25',
      minFee: '1.50',
      startAtUtc: '2026-12-18T00:00:00.000Z',
      endAtUtc: null,
      reason: 'Adjust mobile top-up fee',
    });

    expect(updated.type).toBe('PERCENTAGE');
    if (updated.type === 'PERCENTAGE') {
      expect(updated.percentage).toBe('2.25');
    }
    expect(updated.minFee.toString()).toBe('1.50');
    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0]).toMatchObject({
      actor: actorId,
      action: 'UPDATE_FEE_RULE',
      entityType: 'FeeRule',
      entityId: 'rule-topupnet',
      reason: 'Adjust mobile top-up fee',
    });
  });

  it('accepts a valid TIERED update, sorts tiers with null last, and records audit', async () => {
    const updated = await service.updateFeeRule(actorId, {
      feeRuleId: 'rule-netco',
      type: 'TIERED',
      value: '0.00',
      minFee: '0.00',
      startAtUtc: '2026-12-18T00:00:00.000Z',
      endAtUtc: null,
      tiers: [
        { upToAmount: null, fee: '5.00' },
        { upToAmount: '250.00', fee: '2.50' },
      ],
      reason: 'Adjust internet tiers',
    });

    expect(updated.type).toBe('TIERED');
    expect(updated.tiers).toHaveLength(2);
    expect(updated.tiers[0].upToAmount?.toString()).toBe('250.00');
    expect(updated.tiers[0].fee.toString()).toBe('2.50');
    expect(updated.tiers[1].upToAmount).toBeNull();
    expect(updated.tiers[1].fee.toString()).toBe('5.00');
    expect(audit.entries).toHaveLength(1);
  });

  it('rejects a TIERED update whose last tier has a non-null upToAmount with BusinessRuleError and HTTP 422', async () => {
    const payload = {
      feeRuleId: 'rule-netco',
      type: 'TIERED' as const,
      value: '0.00',
      minFee: '0.00',
      startAtUtc: '2026-12-18T00:00:00.000Z',
      endAtUtc: null,
      tiers: [{ upToAmount: '200.00', fee: '2.00' }],
      reason: 'Missing catch-all tier',
    };

    await expect(service.updateFeeRule(actorId, payload)).rejects.toThrow(
      BusinessRuleError,
    );
    await request(app.getHttpServer())
      .put('/admin/fee-rules')
      .set('x-user-id', actorId)
      .set('x-user-role', 'ADMIN')
      .send(payload)
      .expect(422);

    expect(audit.entries).toHaveLength(0);
  });

  it('rejects a negative percentage with BusinessRuleError and HTTP 422', async () => {
    const payload = {
      feeRuleId: 'rule-topupnet',
      type: 'PERCENTAGE' as const,
      value: '-0.50',
      minFee: '1.00',
      startAtUtc: '2026-12-18T00:00:00.000Z',
      endAtUtc: null,
      reason: 'Negative percentage test',
    };

    await expect(service.updateFeeRule(actorId, payload)).rejects.toThrow(
      BusinessRuleError,
    );
    await request(app.getHttpServer())
      .put('/admin/fee-rules')
      .set('x-user-id', actorId)
      .set('x-user-role', 'ADMIN')
      .send(payload)
      .expect(422);

    expect(audit.entries).toHaveLength(0);
  });

  it('rejects a PROMOTION update with startAtUtc after endAtUtc with BusinessRuleError and HTTP 422', async () => {
    const payload = {
      feeRuleId: 'rule-promo',
      type: 'PROMOTION' as const,
      value: '0.00',
      minFee: '0.00',
      startAtUtc: '2026-12-20T00:00:00.000Z',
      endAtUtc: '2026-12-18T00:00:00.000Z',
      reason: 'Invalid promo window',
    };

    await expect(service.updateFeeRule(actorId, payload)).rejects.toThrow(
      BusinessRuleError,
    );
    await request(app.getHttpServer())
      .put('/admin/fee-rules')
      .set('x-user-id', actorId)
      .set('x-user-role', 'ADMIN')
      .send(payload)
      .expect(422);

    expect(audit.entries).toHaveLength(0);
  });
});

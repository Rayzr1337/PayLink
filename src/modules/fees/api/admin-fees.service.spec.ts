import { BusinessRuleError, NotFoundError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { InMemoryAudit } from '../../../shared/testing/in-memory-audit';
import type {
  FeeRuleData,
  LimitConfigData,
} from '../application/fee-rule.repository';
import { InMemoryFeeRuleRepository } from '../testing/in-memory-fee-rule.repository';
import { AdminFeesService } from './admin-fees.service';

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

describe('AdminFeesService', () => {
  const actorId = '00000000-0000-4000-8000-000000000002';

  it('lists fee rules and limit configs', async () => {
    const repo = new InMemoryFeeRuleRepository(
      createInitialRules(),
      createInitialLimits(),
    );
    const audit = new InMemoryAudit();
    const service = new AdminFeesService(repo, audit);

    const rules = await service.listFeeRules();
    const limits = await service.listLimitConfigs();

    expect(rules).toHaveLength(1);
    expect(limits).toHaveLength(1);
  });

  describe('updateFeeRule', () => {
    it('updates a fee rule and records AuditPort entry with actor, action, entityType, entityId, and reason', async () => {
      const repo = new InMemoryFeeRuleRepository(
        createInitialRules(),
        createInitialLimits(),
      );
      const audit = new InMemoryAudit();
      const service = new AdminFeesService(repo, audit);

      const updated = await service.updateFeeRule(actorId, {
        feeRuleId: 'rule-electroco',
        type: 'FIXED',
        value: '3.00',
        minFee: '0.00',
        startAtUtc: '2026-12-18T00:00:00.000Z',
        endAtUtc: '2026-12-31T00:00:00.000Z',
        reason: 'Holiday fee adjustment',
      });

      expect(updated.type).toBe('FIXED');
      if (updated.type === 'FIXED') {
        expect(updated.amount.toString()).toBe('3.00');
      }
      expect(audit.entries).toHaveLength(1);
      expect(audit.entries[0]).toMatchObject({
        actor: actorId,
        action: 'UPDATE_FEE_RULE',
        entityType: 'FeeRule',
        entityId: 'rule-electroco',
        reason: 'Holiday fee adjustment',
      });
    });

    it.each(['', '   '])(
      'rejects empty or whitespace reason (%j) without updating or auditing',
      async (badReason) => {
        const repo = new InMemoryFeeRuleRepository(
          createInitialRules(),
          createInitialLimits(),
        );
        const audit = new InMemoryAudit();
        const service = new AdminFeesService(repo, audit);

        await expect(
          service.updateFeeRule(actorId, {
            feeRuleId: 'rule-electroco',
            type: 'FIXED',
            value: '3.00',
            minFee: '0.00',
            startAtUtc: '2026-12-18T00:00:00.000Z',
            endAtUtc: null,
            reason: badReason,
          }),
        ).rejects.toThrow(BusinessRuleError);

        expect(audit.entries).toHaveLength(0);
      },
    );

    it('rejects startAtUtc after endAtUtc without updating or auditing', async () => {
      const repo = new InMemoryFeeRuleRepository(
        createInitialRules(),
        createInitialLimits(),
      );
      const audit = new InMemoryAudit();
      const service = new AdminFeesService(repo, audit);

      await expect(
        service.updateFeeRule(actorId, {
          feeRuleId: 'rule-electroco',
          type: 'FIXED',
          value: '3.00',
          minFee: '0.00',
          startAtUtc: '2026-12-20T00:00:00.000Z',
          endAtUtc: '2026-12-18T00:00:00.000Z',
          reason: 'Invalid window',
        }),
      ).rejects.toThrow(BusinessRuleError);

      expect(audit.entries).toHaveLength(0);
    });

    it('rejects missing FeeRule with NotFoundError without auditing', async () => {
      const repo = new InMemoryFeeRuleRepository([], createInitialLimits());
      const audit = new InMemoryAudit();
      const service = new AdminFeesService(repo, audit);

      await expect(
        service.updateFeeRule(actorId, {
          feeRuleId: 'non-existent',
          type: 'FIXED',
          value: '3.00',
          minFee: '0.00',
          startAtUtc: '2026-12-18T00:00:00.000Z',
          endAtUtc: null,
          reason: 'Valid reason',
        }),
      ).rejects.toThrow(NotFoundError);

      expect(audit.entries).toHaveLength(0);
    });
  });

  describe('updateLimitConfig', () => {
    it('updates limits and records AuditPort entry with actor, action, entityType, entityId, and reason', async () => {
      const repo = new InMemoryFeeRuleRepository(
        createInitialRules(),
        createInitialLimits(),
      );
      const audit = new InMemoryAudit();
      const service = new AdminFeesService(repo, audit);

      const updated = await service.updateLimitConfig(actorId, {
        verificationLevel: 'BASIC',
        dailyLimit: '6000.00',
        minSinglePayment: '10.00',
        maxSinglePayment: '9000.00',
        reason: 'Policy update',
      });

      expect(updated.dailyLimit.toString()).toBe('6000.00');
      expect(updated.minSinglePayment.toString()).toBe('10.00');
      expect(updated.maxSinglePayment.toString()).toBe('9000.00');
      expect(audit.entries).toHaveLength(1);
      expect(audit.entries[0]).toMatchObject({
        actor: actorId,
        action: 'UPDATE_LIMIT_CONFIG',
        entityType: 'LimitConfig',
        entityId: 'limit-basic',
        reason: 'Policy update',
      });
    });

    it('rejects empty reason without updating or auditing', async () => {
      const repo = new InMemoryFeeRuleRepository(
        createInitialRules(),
        createInitialLimits(),
      );
      const audit = new InMemoryAudit();
      const service = new AdminFeesService(repo, audit);

      await expect(
        service.updateLimitConfig(actorId, {
          verificationLevel: 'BASIC',
          dailyLimit: '6000.00',
          minSinglePayment: '10.00',
          maxSinglePayment: '9000.00',
          reason: '   ',
        }),
      ).rejects.toThrow(BusinessRuleError);

      expect(audit.entries).toHaveLength(0);
    });

    it('rejects minSinglePayment greater than maxSinglePayment without updating or auditing', async () => {
      const repo = new InMemoryFeeRuleRepository(
        createInitialRules(),
        createInitialLimits(),
      );
      const audit = new InMemoryAudit();
      const service = new AdminFeesService(repo, audit);

      await expect(
        service.updateLimitConfig(actorId, {
          verificationLevel: 'BASIC',
          dailyLimit: '6000.00',
          minSinglePayment: '10001.00',
          maxSinglePayment: '10000.00',
          reason: 'Invalid range',
        }),
      ).rejects.toThrow(BusinessRuleError);

      expect(audit.entries).toHaveLength(0);
    });
  });
});

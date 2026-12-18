import { Money } from '../../../shared/money';
import type { PrismaService } from '../../../prisma/prisma.service';
import { PrismaFeeRuleRepository } from './prisma-fee-rule.repository';

function dec(value: string) {
  return { toString: () => value };
}

function createMockPrisma() {
  return {
    feeRule: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    feeTier: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    limitConfig: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(),
  };
}

describe('PrismaFeeRuleRepository (unit)', () => {
  it('findBillerRulesByBillerName queries biller-level rules case-insensitively and returns Money values', async () => {
    const prisma = createMockPrisma();
    prisma.feeRule.findMany.mockResolvedValue([
      {
        feeRuleId: 'rule-1',
        billerId: 'biller-1',
        billerServiceId: null,
        type: 'FIXED',
        value: dec('2.50'),
        minFee: dec('0.00'),
        startAtUtc: new Date('1970-01-01T00:00:00.000Z'),
        endAtUtc: null,
        biller: { name: 'ElectroCo' },
        tiers: [],
      },
    ]);

    const repo = new PrismaFeeRuleRepository(prisma as unknown as PrismaService);
    const rules = await repo.findBillerRulesByBillerName('ELECTROCO');

    expect(prisma.feeRule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          billerId: { not: null },
          billerServiceId: null,
        }),
      }),
    );
    expect(rules).toHaveLength(1);
    expect(rules[0].type).toBe('FIXED');
    if (rules[0].type === 'FIXED') {
      expect(rules[0].amount).toBeInstanceOf(Money);
      expect(rules[0].amount.toString()).toBe('2.50');
    }
  });

  it('findFeeRuleById returns null when rule does not exist', async () => {
    const prisma = createMockPrisma();
    prisma.feeRule.findUnique.mockResolvedValue(null);

    const repo = new PrismaFeeRuleRepository(prisma as unknown as PrismaService);
    const result = await repo.findFeeRuleById('missing-id');

    expect(result).toBeNull();
  });

  it('findLimitConfig returns null when missing and Money fields when present', async () => {
    const prisma = createMockPrisma();
    prisma.limitConfig.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        limitConfigId: 'limit-verified',
        verificationLevel: 'VERIFIED',
        dailyLimit: dec('30000.00'),
        minSinglePayment: dec('5.00'),
        maxSinglePayment: dec('10000.00'),
      });

    const repo = new PrismaFeeRuleRepository(prisma as unknown as PrismaService);

    expect(await repo.findLimitConfig('BASIC')).toBeNull();

    const verified = await repo.findLimitConfig('VERIFIED');
    expect(verified).not.toBeNull();
    expect(verified?.dailyLimit).toBeInstanceOf(Money);
    expect(verified?.dailyLimit.toString()).toBe('30000.00');
    expect(verified?.minSinglePayment.toString()).toBe('5.00');
    expect(verified?.maxSinglePayment.toString()).toBe('10000.00');
  });

  it('updateFeeRule persists changes and returns mapped FeeRuleData', async () => {
    const prisma = createMockPrisma();
    const startAtUtc = new Date('2026-12-18T00:00:00.000Z');
    const updatedRow = {
      feeRuleId: 'rule-1',
      billerId: 'biller-1',
      billerServiceId: null,
      type: 'FIXED',
      value: dec('3.00'),
      minFee: dec('0.00'),
      startAtUtc,
      endAtUtc: null,
      biller: { name: 'ElectroCo' },
      tiers: [],
    };
    prisma.$transaction.mockImplementation(
      async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.feeRule.update.mockResolvedValue(updatedRow);

    const repo = new PrismaFeeRuleRepository(prisma as unknown as PrismaService);
    const result = await repo.updateFeeRule({
      feeRuleId: 'rule-1',
      type: 'FIXED',
      amount: Money.of('3.00'),
      minFee: Money.of('0.00'),
      startAtUtc,
      endAtUtc: null,
    });

    expect(result.type).toBe('FIXED');
    if (result.type === 'FIXED') {
      expect(result.amount.toString()).toBe('3.00');
    }
  });

  it('updateLimitConfig persists updated limits and returns Money values', async () => {
    const prisma = createMockPrisma();
    prisma.limitConfig.update.mockResolvedValue({
      limitConfigId: 'limit-basic',
      verificationLevel: 'BASIC',
      dailyLimit: dec('6000.00'),
      minSinglePayment: dec('10.00'),
      maxSinglePayment: dec('9000.00'),
    });

    const repo = new PrismaFeeRuleRepository(prisma as unknown as PrismaService);
    const result = await repo.updateLimitConfig({
      verificationLevel: 'BASIC',
      dailyLimit: Money.of('6000.00'),
      minSinglePayment: Money.of('10.00'),
      maxSinglePayment: Money.of('9000.00'),
    });

    expect(result.dailyLimit).toBeInstanceOf(Money);
    expect(result.dailyLimit.toString()).toBe('6000.00');
    expect(result.minSinglePayment.toString()).toBe('10.00');
    expect(result.maxSinglePayment.toString()).toBe('9000.00');
  });
});

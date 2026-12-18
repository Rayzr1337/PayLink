import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../../generated/prisma/client';
import {
  FeeRuleType,
  VerificationLevel,
} from '../../../../generated/prisma/enums';
import type { PrismaService } from '../../../prisma/prisma.service';
import { DEFAULT_BUSINESS_RULES } from '../../../shared/config/business-rules';
import { Money } from '../../../shared/money';
import { FeesService } from '../application/fees.service';
import { PrismaFeeRuleRepository } from './prisma-fee-rule.repository';

/**
 * CI Integration Test for PrismaFeeRuleRepository against paylink_test.
 * Not executed locally (requires PostgreSQL in CI with DATABASE_URL set).
 */
describe('PrismaFeeRuleRepository (integration)', () => {
  const testIds = {
    billerElectro: '11111111-1111-4111-8111-111111111101',
    billerNet: '11111111-1111-4111-8111-111111111102',
    serviceElectro: '11111111-1111-4111-8111-111111111111',
    ruleElectroBase: '11111111-1111-4111-8111-111111111121',
    ruleElectroPromo: '11111111-1111-4111-8111-111111111122',
    ruleElectroService: '11111111-1111-4111-8111-111111111123',
    ruleNetTiered: '11111111-1111-4111-8111-111111111124',
    tierNet200: '11111111-1111-4111-8111-111111111131',
    tierNetAbove: '11111111-1111-4111-8111-111111111132',
    limitBasic: '11111111-1111-4111-8111-111111111141',
  } as const;

  let prisma: PrismaClient;
  let repository: PrismaFeeRuleRepository;
  let feesService: FeesService;

  beforeAll(async () => {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL must be set to run integration tests');
    }

    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString }),
    });
    await prisma.$connect();

    repository = new PrismaFeeRuleRepository(prisma as unknown as PrismaService);
    feesService = new FeesService(repository, DEFAULT_BUSINESS_RULES);

    await prisma.feeTier.deleteMany({
      where: { feeTierId: { in: [testIds.tierNet200, testIds.tierNetAbove] } },
    });
    await prisma.feeRule.deleteMany({
      where: {
        feeRuleId: {
          in: [
            testIds.ruleElectroBase,
            testIds.ruleElectroPromo,
            testIds.ruleElectroService,
            testIds.ruleNetTiered,
          ],
        },
      },
    });
    await prisma.billerService.deleteMany({
      where: { billerServiceId: testIds.serviceElectro },
    });
    await prisma.biller.deleteMany({
      where: { billerId: { in: [testIds.billerElectro, testIds.billerNet] } },
    });

    await prisma.biller.createMany({
      data: [
        { billerId: testIds.billerElectro, name: 'ElectroCoInt', active: true },
        { billerId: testIds.billerNet, name: 'NetCoInt', active: true },
      ],
    });

    await prisma.billerService.create({
      data: {
        billerServiceId: testIds.serviceElectro,
        billerId: testIds.billerElectro,
        name: 'ElectricityInt',
        requiredInputFields: ['meterNumber'],
        minAmount: '5.00',
        maxAmount: '10000.00',
        active: true,
      },
    });

    await prisma.feeRule.createMany({
      data: [
        {
          feeRuleId: testIds.ruleElectroBase,
          billerId: testIds.billerElectro,
          type: FeeRuleType.FIXED,
          value: '2.50',
          minFee: '0.00',
          startAtUtc: new Date('2026-01-01T00:00:00.000Z'),
          endAtUtc: null,
        },
        {
          feeRuleId: testIds.ruleElectroPromo,
          billerId: testIds.billerElectro,
          type: FeeRuleType.PROMOTION,
          value: '0.00',
          minFee: '0.00',
          startAtUtc: new Date('2026-12-18T00:00:00.000Z'),
          endAtUtc: new Date('2026-12-19T00:00:00.000Z'),
        },
        {
          feeRuleId: testIds.ruleElectroService,
          billerServiceId: testIds.serviceElectro,
          type: FeeRuleType.FIXED,
          value: '99.00',
          minFee: '0.00',
          startAtUtc: new Date('2026-12-10T00:00:00.000Z'),
          endAtUtc: null,
        },
        {
          feeRuleId: testIds.ruleNetTiered,
          billerId: testIds.billerNet,
          type: FeeRuleType.TIERED,
          value: '0.00',
          minFee: '0.00',
          startAtUtc: new Date('2026-01-01T00:00:00.000Z'),
          endAtUtc: null,
        },
      ],
    });

    await prisma.feeTier.createMany({
      data: [
        {
          feeTierId: testIds.tierNetAbove,
          feeRuleId: testIds.ruleNetTiered,
          upToAmount: null,
          fee: '4.00',
        },
        {
          feeTierId: testIds.tierNet200,
          feeRuleId: testIds.ruleNetTiered,
          upToAmount: '200.00',
          fee: '2.00',
        },
      ],
    });

    await prisma.limitConfig.upsert({
      where: { verificationLevel: VerificationLevel.BASIC },
      update: {
        dailyLimit: '5000.00',
        minSinglePayment: '5.00',
        maxSinglePayment: '10000.00',
      },
      create: {
        limitConfigId: testIds.limitBasic,
        verificationLevel: VerificationLevel.BASIC,
        dailyLimit: '5000.00',
        minSinglePayment: '5.00',
        maxSinglePayment: '10000.00',
      },
    });
  });

  afterAll(async () => {
    if (!prisma) {
      return;
    }
    await prisma.feeTier.deleteMany({
      where: { feeTierId: { in: [testIds.tierNet200, testIds.tierNetAbove] } },
    });
    await prisma.feeRule.deleteMany({
      where: {
        feeRuleId: {
          in: [
            testIds.ruleElectroBase,
            testIds.ruleElectroPromo,
            testIds.ruleElectroService,
            testIds.ruleNetTiered,
          ],
        },
      },
    });
    await prisma.billerService.deleteMany({
      where: { billerServiceId: testIds.serviceElectro },
    });
    await prisma.biller.deleteMany({
      where: { billerId: { in: [testIds.billerElectro, testIds.billerNet] } },
    });
    await prisma.$disconnect();
  });

  it('loads biller rules, ignores billerServiceId rules, orders tiers null-last, and applies promotion window', async () => {
    const insidePromo = await feesService.calculateFee({
      billerCode: 'ELECTROCOINT',
      amount: Money.of('100.00'),
      at: new Date('2026-12-18T12:00:00.000Z'),
    });
    const outsidePromo = await feesService.calculateFee({
      billerCode: 'ELECTROCOINT',
      amount: Money.of('100.00'),
      at: new Date('2026-12-19T00:00:00.000Z'),
    });
    const netAt200 = await feesService.calculateFee({
      billerCode: 'NETCOINT',
      amount: Money.of('200.00'),
      at: new Date('2026-12-18T12:00:00.000Z'),
    });
    const netAbove200 = await feesService.calculateFee({
      billerCode: 'NETCOINT',
      amount: Money.of('200.01'),
      at: new Date('2026-12-18T12:00:00.000Z'),
    });

    expect(insidePromo.toString()).toBe('0.00');
    expect(outsidePromo.toString()).toBe('2.50');
    expect(netAt200.toString()).toBe('2.00');
    expect(netAbove200.toString()).toBe('4.00');
  });

  it('reads and updates LimitConfig rows as Money', async () => {
    const initial = await feesService.getLimits('BASIC');
    expect(initial.daily.toString()).toBe('5000.00');

    const updated = await repository.updateLimitConfig({
      verificationLevel: 'BASIC',
      dailyLimit: Money.of('7500.00'),
      minSinglePayment: Money.of('5.00'),
      maxSinglePayment: Money.of('10000.00'),
    });
    expect(updated.dailyLimit.toString()).toBe('7500.00');

    const reloaded = await feesService.getLimits('BASIC');
    expect(reloaded.daily.toString()).toBe('7500.00');
  });
});

import { DEFAULT_BUSINESS_RULES } from '../../../shared/config/business-rules';
import { NotFoundError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { UnknownBillerFeeRuleError } from '../domain/fee-calculator';
import { InMemoryFeeRuleRepository } from '../testing/in-memory-fee-rule.repository';
import { codeToBillerName } from './biller-code';
import type { FeeRuleData, LimitConfigData } from './fee-rule.repository';
import { FeesService } from './fees.service';

const EPOCH = new Date('1970-01-01T00:00:00.000Z');

function createSeededRules(): FeeRuleData[] {
  return [
    {
      feeRuleId: 'rule-electroco',
      billerId: 'biller-electroco',
      billerServiceId: null,
      billerName: 'ElectroCo',
      type: 'FIXED',
      amount: Money.of('2.50'),
      minFee: Money.of('0.00'),
      startAtUtc: EPOCH,
      endAtUtc: null,
      tiers: [],
    },
    {
      feeRuleId: 'rule-aquaco',
      billerId: 'biller-aquaco',
      billerServiceId: null,
      billerName: 'AquaCo',
      type: 'FIXED',
      amount: Money.of('2.50'),
      minFee: Money.of('0.00'),
      startAtUtc: EPOCH,
      endAtUtc: null,
      tiers: [],
    },
    {
      feeRuleId: 'rule-topupnet',
      billerId: 'biller-topupnet',
      billerServiceId: null,
      billerName: 'TopUpNet',
      type: 'PERCENTAGE',
      percentage: '1.50',
      minFee: Money.of('1.00'),
      startAtUtc: EPOCH,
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
      startAtUtc: EPOCH,
      endAtUtc: null,
      tiers: [
        { upToAmount: Money.of('200.00'), fee: Money.of('2.00') },
        { upToAmount: null, fee: Money.of('4.00') },
      ],
    },
  ];
}

function createSeededLimits(): LimitConfigData[] {
  return [
    {
      limitConfigId: 'limit-basic',
      verificationLevel: 'BASIC',
      dailyLimit: Money.of('5000.00'),
      minSinglePayment: Money.of('5.00'),
      maxSinglePayment: Money.of('10000.00'),
    },
    {
      limitConfigId: 'limit-verified',
      verificationLevel: 'VERIFIED',
      dailyLimit: Money.of('30000.00'),
      minSinglePayment: Money.of('5.00'),
      maxSinglePayment: Money.of('10000.00'),
    },
  ];
}

describe('codeToBillerName', () => {
  it('normalizes billerCode to uppercase for case-insensitive Biller.name lookup', () => {
    expect(codeToBillerName('electroco')).toBe('ELECTROCO');
    expect(codeToBillerName('TopUpNet')).toBe('TOPUPNET');
  });
});

describe('FeesService (FeePort)', () => {
  const defaultAt = new Date('2026-12-18T12:00:00.000Z');

  describe('calculateFee', () => {
    it.each([
      ['ELECTROCO', '5.00', '2.50'],
      ['AQUACO', '250.00', '2.50'],
      ['TOPUPNET', '10.00', '1.00'],
      ['TOPUPNET', '66.67', '1.00'],
      ['TOPUPNET', '67.00', '1.01'],
      ['TOPUPNET', '100.33', '1.50'],
      ['TOPUPNET', '100.34', '1.51'],
      ['NETCO', '5.00', '2.00'],
      ['NETCO', '200.00', '2.00'],
      ['NETCO', '200.01', '4.00'],
      ['NETCO', '1000.00', '4.00'],
    ])(
      'calculates %s fee for amount %s as %s using repository rules',
      async (billerCode, amount, expectedFee) => {
        const repo = new InMemoryFeeRuleRepository(
          createSeededRules(),
          createSeededLimits(),
        );
        const service = new FeesService(repo, DEFAULT_BUSINESS_RULES);

        const fee = await service.calculateFee({
          billerCode,
          amount: Money.of(amount),
          at: defaultAt,
        });

        expect(fee).toBeInstanceOf(Money);
        expect(fee.toString()).toBe(expectedFee);
      },
    );

    it('applies PROMOTION rule inside [startAtUtc, endAtUtc) and falls back to normal rule outside', async () => {
      const promoStart = new Date('2026-12-18T00:00:00.000Z');
      const promoEnd = new Date('2026-12-19T00:00:00.000Z');
      const repo = new InMemoryFeeRuleRepository(
        [
          ...createSeededRules(),
          {
            feeRuleId: 'rule-electroco-promo',
            billerId: 'biller-electroco',
            billerServiceId: null,
            billerName: 'ElectroCo',
            type: 'PROMOTION',
            minFee: Money.of('0.00'),
            startAtUtc: promoStart,
            endAtUtc: promoEnd,
            tiers: [],
          },
        ],
        createSeededLimits(),
      );
      const service = new FeesService(repo, DEFAULT_BUSINESS_RULES);

      const insideFee = await service.calculateFee({
        billerCode: 'ELECTROCO',
        amount: Money.of('100.00'),
        at: promoStart,
      });
      const atEndFee = await service.calculateFee({
        billerCode: 'ELECTROCO',
        amount: Money.of('100.00'),
        at: promoEnd,
      });
      const otherBillerFee = await service.calculateFee({
        billerCode: 'AQUACO',
        amount: Money.of('100.00'),
        at: new Date('2026-12-18T12:00:00.000Z'),
      });

      expect(insideFee.toString()).toBe('0.00');
      expect(atEndFee.toString()).toBe('2.50');
      expect(otherBillerFee.toString()).toBe('2.50');
    });

    it('selects the active biller-level rule with latest startAtUtc and ignores expired, future, and service-level rules', async () => {
      const repo = new InMemoryFeeRuleRepository(
        [
          {
            feeRuleId: 'rule-old',
            billerId: 'biller-electroco',
            billerServiceId: null,
            billerName: 'ElectroCo',
            type: 'FIXED',
            amount: Money.of('1.00'),
            minFee: Money.of('0.00'),
            startAtUtc: new Date('2026-01-01T00:00:00.000Z'),
            endAtUtc: null,
            tiers: [],
          },
          {
            feeRuleId: 'rule-expired',
            billerId: 'biller-electroco',
            billerServiceId: null,
            billerName: 'ElectroCo',
            type: 'FIXED',
            amount: Money.of('9.99'),
            minFee: Money.of('0.00'),
            startAtUtc: new Date('2026-06-01T00:00:00.000Z'),
            endAtUtc: new Date('2026-12-01T00:00:00.000Z'),
            tiers: [],
          },
          {
            feeRuleId: 'rule-active-latest',
            billerId: 'biller-electroco',
            billerServiceId: null,
            billerName: 'ElectroCo',
            type: 'FIXED',
            amount: Money.of('3.25'),
            minFee: Money.of('0.00'),
            startAtUtc: new Date('2026-12-10T00:00:00.000Z'),
            endAtUtc: null,
            tiers: [],
          },
          {
            feeRuleId: 'rule-future',
            billerId: 'biller-electroco',
            billerServiceId: null,
            billerName: 'ElectroCo',
            type: 'FIXED',
            amount: Money.of('7.00'),
            minFee: Money.of('0.00'),
            startAtUtc: new Date('2026-12-25T00:00:00.000Z'),
            endAtUtc: null,
            tiers: [],
          },
          {
            feeRuleId: 'rule-service-override',
            billerId: null,
            billerServiceId: 'service-electricity',
            billerName: 'ElectroCo',
            type: 'FIXED',
            amount: Money.of('99.00'),
            minFee: Money.of('0.00'),
            startAtUtc: new Date('2026-12-15T00:00:00.000Z'),
            endAtUtc: null,
            tiers: [],
          },
        ],
        createSeededLimits(),
      );
      const service = new FeesService(repo, DEFAULT_BUSINESS_RULES);

      const fee = await service.calculateFee({
        billerCode: 'ELECTROCO',
        amount: Money.of('100.00'),
        at: defaultAt,
      });

      expect(fee.toString()).toBe('3.25');
    });

    it('throws UnknownBillerFeeRuleError for an unknown billerCode', async () => {
      const repo = new InMemoryFeeRuleRepository(
        createSeededRules(),
        createSeededLimits(),
      );
      const service = new FeesService(repo, DEFAULT_BUSINESS_RULES);

      await expect(
        service.calculateFee({
          billerCode: 'UNKNOWN_BILLER',
          amount: Money.of('100.00'),
          at: defaultAt,
        }),
      ).rejects.toThrow(UnknownBillerFeeRuleError);
    });
  });

  describe('calculateCommission', () => {
    it.each([
      ['2.50', '1.00'],
      ['1.50', '0.60'],
      ['1.00', '0.40'],
      ['1.01', '0.40'],
      ['1.51', '0.60'],
      ['4.00', '1.60'],
      ['2.00', '0.80'],
      ['0.00', '0.00'],
    ])(
      'calculates commission from configured percentage (40%) for fee %s as %s',
      async (feeAmount, expectedCommission) => {
        const repo = new InMemoryFeeRuleRepository();
        const service = new FeesService(repo, DEFAULT_BUSINESS_RULES);

        const commission = await service.calculateCommission(
          Money.of(feeAmount),
        );

        expect(commission).toBeInstanceOf(Money);
        expect(commission.toString()).toBe(expectedCommission);
      },
    );

    it('reads commissionPercentage from injected BusinessRules config instead of hardcoding 40%', async () => {
      const repo = new InMemoryFeeRuleRepository();
      const customConfig = {
        ...DEFAULT_BUSINESS_RULES,
        commissionPercentage: 25,
      };
      const service = new FeesService(repo, customConfig);

      const commission = await service.calculateCommission(Money.of('2.00'));

      expect(commission.toString()).toBe('0.50');
    });
  });

  describe('getLimits', () => {
    it('returns Money limits for BASIC verification level', async () => {
      const repo = new InMemoryFeeRuleRepository(
        createSeededRules(),
        createSeededLimits(),
      );
      const service = new FeesService(repo, DEFAULT_BUSINESS_RULES);

      const limits = await service.getLimits('BASIC');

      expect(limits.daily).toBeInstanceOf(Money);
      expect(limits.minSingle).toBeInstanceOf(Money);
      expect(limits.maxSingle).toBeInstanceOf(Money);
      expect(limits.daily.toString()).toBe('5000.00');
      expect(limits.minSingle.toString()).toBe('5.00');
      expect(limits.maxSingle.toString()).toBe('10000.00');
    });

    it('returns Money limits for VERIFIED verification level', async () => {
      const repo = new InMemoryFeeRuleRepository(
        createSeededRules(),
        createSeededLimits(),
      );
      const service = new FeesService(repo, DEFAULT_BUSINESS_RULES);

      const limits = await service.getLimits('VERIFIED');

      expect(limits.daily.toString()).toBe('30000.00');
      expect(limits.minSingle.toString()).toBe('5.00');
      expect(limits.maxSingle.toString()).toBe('10000.00');
    });

    it('throws NotFoundError when LimitConfig row for level is missing', async () => {
      const repo = new InMemoryFeeRuleRepository(createSeededRules(), []);
      const service = new FeesService(repo, DEFAULT_BUSINESS_RULES);

      await expect(service.getLimits('BASIC')).rejects.toThrow(NotFoundError);
    });
  });
});

import { Money } from '../../../shared/money';
import {
  calculateFee,
  UnknownBillerFeeRuleError,
} from '../domain/fee-calculator';
import {
  mapPrismaFeeRulesToCalculationConfig,
  mapPrismaFeeRuleToData,
  mapPrismaLimitConfigToData,
  type DecimalLike,
  type PrismaFeeRuleRow,
  type PrismaLimitConfigRow,
} from './prisma-fee-rule.mapper';

function dec(value: string): DecimalLike {
  return { toString: () => value };
}

describe('prisma-fee-rule.mapper', () => {
  const at = new Date('2026-12-18T12:00:00.000Z');
  const epoch = new Date('1970-01-01T00:00:00.000Z');

  describe('mapPrismaFeeRuleToData', () => {
    it('converts Prisma Decimal values to Money for FIXED rule', () => {
      const row: PrismaFeeRuleRow = {
        feeRuleId: 'rule-fixed',
        billerId: 'biller-1',
        billerServiceId: null,
        type: 'FIXED',
        value: dec('2.50'),
        minFee: dec('0.00'),
        startAtUtc: epoch,
        endAtUtc: null,
        biller: { name: 'ElectroCo' },
        tiers: [],
      };

      const mapped = mapPrismaFeeRuleToData(row);

      expect(mapped.type).toBe('FIXED');
      if (mapped.type === 'FIXED') {
        expect(mapped.amount).toBeInstanceOf(Money);
        expect(mapped.amount.toString()).toBe('2.50');
      }
      expect(mapped.minFee).toBeInstanceOf(Money);
      expect(mapped.minFee.toString()).toBe('0.00');
    });

    it('preserves percentage value as percentage points string (1.50 = 1.5%) and converts minFee to Money', () => {
      const row: PrismaFeeRuleRow = {
        feeRuleId: 'rule-pct',
        billerId: 'biller-2',
        billerServiceId: null,
        type: 'PERCENTAGE',
        value: dec('1.50'),
        minFee: dec('1.00'),
        startAtUtc: epoch,
        endAtUtc: null,
        biller: { name: 'TopUpNet' },
        tiers: [],
      };

      const mapped = mapPrismaFeeRuleToData(row);

      expect(mapped.type).toBe('PERCENTAGE');
      if (mapped.type === 'PERCENTAGE') {
        expect(mapped.percentage).toBe('1.50');
      }
      expect(mapped.minFee).toBeInstanceOf(Money);
      expect(mapped.minFee.toString()).toBe('1.00');
    });

    it('orders FeeTier rows ascending by upToAmount with null upToAmount last and converts Decimal to Money', () => {
      const row: PrismaFeeRuleRow = {
        feeRuleId: 'rule-tiered',
        billerId: 'biller-3',
        billerServiceId: null,
        type: 'TIERED',
        value: dec('0.00'),
        minFee: dec('0.00'),
        startAtUtc: epoch,
        endAtUtc: null,
        biller: { name: 'NetCo' },
        tiers: [
          {
            feeTierId: 'tier-above',
            feeRuleId: 'rule-tiered',
            upToAmount: null,
            fee: dec('4.00'),
          },
          {
            feeTierId: 'tier-500',
            feeRuleId: 'rule-tiered',
            upToAmount: dec('500.00'),
            fee: dec('3.00'),
          },
          {
            feeTierId: 'tier-200',
            feeRuleId: 'rule-tiered',
            upToAmount: dec('200.00'),
            fee: dec('2.00'),
          },
        ],
      };

      const mapped = mapPrismaFeeRuleToData(row);

      expect(mapped.tiers).toHaveLength(3);
      expect(mapped.tiers[0].upToAmount?.toString()).toBe('200.00');
      expect(mapped.tiers[0].fee.toString()).toBe('2.00');
      expect(mapped.tiers[1].upToAmount?.toString()).toBe('500.00');
      expect(mapped.tiers[1].fee.toString()).toBe('3.00');
      expect(mapped.tiers[2].upToAmount).toBeNull();
      expect(mapped.tiers[2].fee.toString()).toBe('4.00');
    });
  });

  describe('mapPrismaFeeRulesToCalculationConfig', () => {
    it('selects active biller-level rule within [startAtUtc, endAtUtc) where latest startAtUtc wins', () => {
      const rows: PrismaFeeRuleRow[] = [
        {
          feeRuleId: 'rule-older',
          billerId: 'biller-1',
          billerServiceId: null,
          type: 'FIXED',
          value: dec('2.00'),
          minFee: dec('0.00'),
          startAtUtc: new Date('2026-01-01T00:00:00.000Z'),
          endAtUtc: null,
          biller: { name: 'ElectroCo' },
          tiers: [],
        },
        {
          feeRuleId: 'rule-latest-active',
          billerId: 'biller-1',
          billerServiceId: null,
          type: 'FIXED',
          value: dec('2.50'),
          minFee: dec('0.00'),
          startAtUtc: new Date('2026-12-01T00:00:00.000Z'),
          endAtUtc: new Date('2026-12-31T00:00:00.000Z'),
          biller: { name: 'ElectroCo' },
          tiers: [],
        },
        {
          feeRuleId: 'rule-future',
          billerId: 'biller-1',
          billerServiceId: null,
          type: 'FIXED',
          value: dec('9.00'),
          minFee: dec('0.00'),
          startAtUtc: new Date('2026-12-20T00:00:00.000Z'),
          endAtUtc: null,
          biller: { name: 'ElectroCo' },
          tiers: [],
        },
        {
          feeRuleId: 'rule-expired-at-boundary',
          billerId: 'biller-1',
          billerServiceId: null,
          type: 'FIXED',
          value: dec('8.00'),
          minFee: dec('0.00'),
          startAtUtc: new Date('2026-12-05T00:00:00.000Z'),
          endAtUtc: at, // exclusive end: inactive at `at`
          biller: { name: 'ElectroCo' },
          tiers: [],
        },
      ];

      const config = mapPrismaFeeRulesToCalculationConfig('ELECTROCO', rows, at);
      const fee = calculateFee(
        { billerCode: 'ELECTROCO', amount: Money.of('100.00'), at },
        config,
      );

      expect(fee.toString()).toBe('2.50');
    });

    it('ignores billerServiceId rules even when active with newer startAtUtc', () => {
      const rows: PrismaFeeRuleRow[] = [
        {
          feeRuleId: 'rule-biller',
          billerId: 'biller-1',
          billerServiceId: null,
          type: 'FIXED',
          value: dec('2.50'),
          minFee: dec('0.00'),
          startAtUtc: new Date('2026-01-01T00:00:00.000Z'),
          endAtUtc: null,
          biller: { name: 'ElectroCo' },
          tiers: [],
        },
        {
          feeRuleId: 'rule-service-only',
          billerId: null,
          billerServiceId: 'service-1',
          type: 'FIXED',
          value: dec('50.00'),
          minFee: dec('0.00'),
          startAtUtc: new Date('2026-12-10T00:00:00.000Z'),
          endAtUtc: null,
          biller: null,
          tiers: [],
        },
      ];

      const config = mapPrismaFeeRulesToCalculationConfig('ELECTROCO', rows, at);
      const fee = calculateFee(
        { billerCode: 'ELECTROCO', amount: Money.of('100.00'), at },
        config,
      );

      expect(fee.toString()).toBe('2.50');
    });

    it('maps active PROMOTION to config.promotion while preserving the normal biller rule', () => {
      const promoStart = new Date('2026-12-18T00:00:00.000Z');
      const promoEnd = new Date('2026-12-19T00:00:00.000Z');
      const rows: PrismaFeeRuleRow[] = [
        {
          feeRuleId: 'rule-normal',
          billerId: 'biller-2',
          billerServiceId: null,
          type: 'PERCENTAGE',
          value: dec('1.50'),
          minFee: dec('1.00'),
          startAtUtc: epoch,
          endAtUtc: null,
          biller: { name: 'TopUpNet' },
          tiers: [],
        },
        {
          feeRuleId: 'rule-promo',
          billerId: 'biller-2',
          billerServiceId: null,
          type: 'PROMOTION',
          value: dec('0.00'),
          minFee: dec('0.00'),
          startAtUtc: promoStart,
          endAtUtc: promoEnd,
          biller: { name: 'TopUpNet' },
          tiers: [],
        },
      ];

      const config = mapPrismaFeeRulesToCalculationConfig('TOPUPNET', rows, at);

      expect(config.rulesByBiller['TOPUPNET']).toEqual({
        type: 'PERCENTAGE',
        percentage: '1.50',
        minFee: Money.of('1.00'),
      });
      expect(config.promotion).toEqual({
        billerCode: 'TOPUPNET',
        startAtUtc: promoStart,
        endAtUtc: promoEnd,
      });

      const insideFee = calculateFee(
        { billerCode: 'TOPUPNET', amount: Money.of('100.00'), at },
        config,
      );
      const outsideFee = calculateFee(
        { billerCode: 'TOPUPNET', amount: Money.of('100.00'), at: promoEnd },
        config,
      );

      expect(insideFee.toString()).toBe('0.00');
      expect(outsideFee.toString()).toBe('1.50');
    });

    it('produces config without the biller when no active biller-level normal rule exists', () => {
      const config = mapPrismaFeeRulesToCalculationConfig('UNKNOWN', [], at);

      expect(() =>
        calculateFee(
          { billerCode: 'UNKNOWN', amount: Money.of('100.00'), at },
          config,
        ),
      ).toThrow(UnknownBillerFeeRuleError);
    });
  });

  describe('mapPrismaLimitConfigToData', () => {
    it('maps Prisma Decimal fields on LimitConfig to Money', () => {
      const row: PrismaLimitConfigRow = {
        limitConfigId: 'limit-basic',
        verificationLevel: 'BASIC',
        dailyLimit: dec('5000.00'),
        minSinglePayment: dec('5.00'),
        maxSinglePayment: dec('10000.00'),
      };

      const mapped = mapPrismaLimitConfigToData(row);

      expect(mapped.verificationLevel).toBe('BASIC');
      expect(mapped.dailyLimit).toBeInstanceOf(Money);
      expect(mapped.dailyLimit.toString()).toBe('5000.00');
      expect(mapped.minSinglePayment).toBeInstanceOf(Money);
      expect(mapped.minSinglePayment.toString()).toBe('5.00');
      expect(mapped.maxSinglePayment).toBeInstanceOf(Money);
      expect(mapped.maxSinglePayment.toString()).toBe('10000.00');
    });
  });
});

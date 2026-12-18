import { Money } from '../../../shared/money';
import {
  calculateCommission,
  calculateFee,
  type FeeCalculationConfig,
} from './fee-calculator';

function createBaseConfig(): FeeCalculationConfig {
  return {
    rulesByBiller: {
      ELECTROCO: {
        type: 'FIXED',
        amount: Money.of('2.50'),
      },
      AQUACO: {
        type: 'FIXED',
        amount: Money.of('2.50'),
      },
      TOPUPNET: {
        type: 'PERCENTAGE',
        percentage: '1.5',
        minFee: Money.of('1.00'),
      },
      NETCO: {
        type: 'TIERED',
        tiers: [
          { upToAmount: Money.of('200.00'), fee: Money.of('2.00') },
          { upToAmount: null, fee: Money.of('4.00') },
        ],
      },
    },
  };
}

describe('Fees domain calculation', () => {
  const defaultAt = new Date('2026-12-18T12:00:00.000Z');

  describe('fixed fee (electricity and water)', () => {
    it.each([
      ['ELECTROCO', '5.00', '2.50'],
      ['ELECTROCO', '100.00', '2.50'],
      ['ELECTROCO', '1000.00', '2.50'],
      ['AQUACO', '5.00', '2.50'],
      ['AQUACO', '250.00', '2.50'],
      ['AQUACO', '1000.00', '2.50'],
    ])(
      'returns fixed 2.50 fee for %s bill amount %s',
      (billerCode, amount, expectedFee) => {
        const fee = calculateFee(
          { billerCode, amount: Money.of(amount), at: defaultAt },
          createBaseConfig(),
        );

        expect(fee.toString()).toBe(expectedFee);
      },
    );
  });

  describe('percentage fee with minimum (mobile top-up)', () => {
    it.each([
      ['10.00', '1.00'],
      ['66.00', '1.00'],
      ['66.67', '1.00'],
      ['67.00', '1.01'],
      ['100.00', '1.50'],
      ['100.33', '1.50'],
      ['100.34', '1.51'],
    ])(
      'calculates mobile top-up fee for amount %s as %s (1.5%, min 1.00, half up)',
      (amount, expectedFee) => {
        const fee = calculateFee(
          { billerCode: 'TOPUPNET', amount: Money.of(amount), at: defaultAt },
          createBaseConfig(),
        );

        expect(fee.toString()).toBe(expectedFee);
      },
    );
  });

  describe('tiered fee (internet)', () => {
    it.each([
      ['5.00', '2.00'],
      ['200.00', '2.00'],
      ['200.01', '4.00'],
      ['1000.00', '4.00'],
    ])(
      'calculates internet tiered fee for amount %s as %s',
      (amount, expectedFee) => {
        const fee = calculateFee(
          { billerCode: 'NETCO', amount: Money.of(amount), at: defaultAt },
          createBaseConfig(),
        );

        expect(fee.toString()).toBe(expectedFee);
      },
    );
  });

  describe('promotion window [startAtUtc, endAtUtc)', () => {
    const startAtUtc = new Date('2026-12-18T00:00:00.000Z');
    const endAtUtc = new Date('2026-12-19T00:00:00.000Z');

    function createPromoConfig(): FeeCalculationConfig {
      return {
        ...createBaseConfig(),
        promotion: {
          billerCode: 'ELECTROCO',
          startAtUtc,
          endAtUtc,
        },
      };
    }

    it('returns normal fee 1ms before promotion window starts', () => {
      const beforeStart = new Date(startAtUtc.getTime() - 1);

      const fee = calculateFee(
        {
          billerCode: 'ELECTROCO',
          amount: Money.of('100.00'),
          at: beforeStart,
        },
        createPromoConfig(),
      );

      expect(fee.toString()).toBe('2.50');
    });

    it('returns 0.00 at exact promotion start boundary', () => {
      const fee = calculateFee(
        {
          billerCode: 'ELECTROCO',
          amount: Money.of('100.00'),
          at: startAtUtc,
        },
        createPromoConfig(),
      );

      expect(fee.toString()).toBe('0.00');
    });

    it('returns 0.00 inside promotion window', () => {
      const insideWindow = new Date('2026-12-18T12:00:00.000Z');

      const fee = calculateFee(
        {
          billerCode: 'ELECTROCO',
          amount: Money.of('100.00'),
          at: insideWindow,
        },
        createPromoConfig(),
      );

      expect(fee.toString()).toBe('0.00');
    });

    it('returns 0.00 1ms before promotion window ends', () => {
      const justBeforeEnd = new Date(endAtUtc.getTime() - 1);

      const fee = calculateFee(
        {
          billerCode: 'ELECTROCO',
          amount: Money.of('100.00'),
          at: justBeforeEnd,
        },
        createPromoConfig(),
      );

      expect(fee.toString()).toBe('0.00');
    });

    it('returns normal fee at exact promotion end boundary (exclusive end)', () => {
      const fee = calculateFee(
        {
          billerCode: 'ELECTROCO',
          amount: Money.of('100.00'),
          at: endAtUtc,
        },
        createPromoConfig(),
      );

      expect(fee.toString()).toBe('2.50');
    });

    it('returns normal fee 1ms after promotion window ends', () => {
      const afterEnd = new Date(endAtUtc.getTime() + 1);

      const fee = calculateFee(
        {
          billerCode: 'ELECTROCO',
          amount: Money.of('100.00'),
          at: afterEnd,
        },
        createPromoConfig(),
      );

      expect(fee.toString()).toBe('2.50');
    });

    it('returns normal fee for another biller during the promotion window', () => {
      const insideWindow = new Date('2026-12-18T12:00:00.000Z');

      const fee = calculateFee(
        {
          billerCode: 'AQUACO',
          amount: Money.of('100.00'),
          at: insideWindow,
        },
        createPromoConfig(),
      );

      expect(fee.toString()).toBe('2.50');
    });
  });

  describe('commission calculation (40% of fee, half up)', () => {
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
      'calculates 40% commission for fee %s as %s',
      (feeAmount, expectedCommission) => {
        const commission = calculateCommission(Money.of(feeAmount), '40');

        expect(commission.toString()).toBe(expectedCommission);
      },
    );
  });
});

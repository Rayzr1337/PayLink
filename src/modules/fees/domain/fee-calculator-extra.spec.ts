import { Money } from '../../../shared/money';
import {
  calculateFee,
  InvalidFeeWindowError,
  UnknownBillerFeeRuleError,
  type FeeCalculationConfig,
} from './fee-calculator';

function createBaseConfig(): FeeCalculationConfig {
  return {
    rulesByBiller: {
      ELECTROCO: {
        type: 'FIXED',
        amount: Money.of('2.50'),
      },
      TOPUPNET: {
        type: 'PERCENTAGE',
        percentage: '1.5',
        minFee: Money.of('1.00'),
      },
    },
  };
}

describe('Fees domain extra cases', () => {
  const startAtUtc = new Date('2026-12-18T00:00:00.000Z');
  const endAtUtc = new Date('2026-12-19T00:00:00.000Z');

  it('throws UnknownBillerFeeRuleError for an unknown billerCode', () => {
    expect(() =>
      calculateFee(
        {
          billerCode: 'UNKNOWN_BILLER',
          amount: Money.of('100.00'),
          at: new Date('2026-12-18T12:00:00.000Z'),
        },
        createBaseConfig(),
      ),
    ).toThrow(UnknownBillerFeeRuleError);
  });

  it('returns 0.00 inside window and normal percentage fee outside window for promoted PERCENTAGE biller (TOPUPNET)', () => {
    const config: FeeCalculationConfig = {
      ...createBaseConfig(),
      promotion: {
        billerCode: 'TOPUPNET',
        startAtUtc,
        endAtUtc,
      },
    };

    const insideFee = calculateFee(
      {
        billerCode: 'TOPUPNET',
        amount: Money.of('100.00'),
        at: new Date('2026-12-18T12:00:00.000Z'),
      },
      config,
    );
    expect(insideFee.toString()).toBe('0.00');

    const outsideFee = calculateFee(
      {
        billerCode: 'TOPUPNET',
        amount: Money.of('100.00'),
        at: endAtUtc,
      },
      config,
    );
    expect(outsideFee.toString()).toBe('1.50');
  });

  it('returns 0.00 any time after startAtUtc when promotion endAtUtc is null', () => {
    const config: FeeCalculationConfig = {
      ...createBaseConfig(),
      promotion: {
        billerCode: 'ELECTROCO',
        startAtUtc,
        endAtUtc: null,
      },
    };

    const farFuture = new Date('2099-01-01T00:00:00.000Z');

    const fee = calculateFee(
      {
        billerCode: 'ELECTROCO',
        amount: Money.of('100.00'),
        at: farFuture,
      },
      config,
    );

    expect(fee.toString()).toBe('0.00');
  });

  it('throws InvalidFeeWindowError when promotion startAtUtc is after endAtUtc', () => {
    const config: FeeCalculationConfig = {
      ...createBaseConfig(),
      promotion: {
        billerCode: 'ELECTROCO',
        startAtUtc: new Date('2026-12-20T00:00:00.000Z'),
        endAtUtc: new Date('2026-12-19T00:00:00.000Z'),
      },
    };

    expect(() =>
      calculateFee(
        {
          billerCode: 'ELECTROCO',
          amount: Money.of('100.00'),
          at: new Date('2026-12-19T12:00:00.000Z'),
        },
        config,
      ),
    ).toThrow(InvalidFeeWindowError);
  });
});

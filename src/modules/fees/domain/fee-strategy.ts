import { Money } from '../../../shared/money';
import {
  InvalidFeeWindowError,
  isWithinWindow,
  type FeeWindowConfig,
} from './fee-window';
import { toPercentageFactor } from './percentage-factor';

export interface FeeTierConfig {
  readonly upToAmount: Money | null;
  readonly fee: Money;
}

export interface FixedFeeRuleConfig extends FeeWindowConfig {
  readonly type: 'FIXED';
  readonly amount: Money;
}

export interface PercentageFeeRuleConfig extends FeeWindowConfig {
  readonly type: 'PERCENTAGE';
  readonly percentage: string | number;
  readonly minFee: Money;
}

export interface TieredFeeRuleConfig extends FeeWindowConfig {
  readonly type: 'TIERED';
  readonly tiers: readonly FeeTierConfig[];
}

export type BillerFeeRuleConfig =
  | FixedFeeRuleConfig
  | PercentageFeeRuleConfig
  | TieredFeeRuleConfig;

export interface FeeStrategy {
  calculate(amount: Money, at: Date): Money;
}

export class FixedFeeStrategy implements FeeStrategy {
  constructor(private readonly amount: Money) {}

  calculate(_amount: Money, _at: Date): Money {
    return this.amount;
  }
}

export class PercentageFeeStrategy implements FeeStrategy {
  private readonly factor: string;

  constructor(
    percentage: string | number,
    private readonly minFee: Money,
  ) {
    this.factor = toPercentageFactor(percentage);
  }

  calculate(amount: Money, _at: Date): Money {
    const calculated = amount.multiply(this.factor);
    return calculated.isLessThan(this.minFee) ? this.minFee : calculated;
  }
}

export class TieredFeeStrategy implements FeeStrategy {
  constructor(
    private readonly billerCode: string,
    private readonly tiers: readonly FeeTierConfig[],
  ) {}

  calculate(amount: Money, _at: Date): Money {
    for (const tier of this.tiers) {
      if (
        tier.upToAmount === null ||
        amount.isLessThanOrEqual(tier.upToAmount)
      ) {
        return tier.fee;
      }
    }

    throw new Error(`No matching fee tier for biller ${this.billerCode}`);
  }
}

export class PromotionFeeStrategy implements FeeStrategy {
  constructor(
    private readonly normalStrategy: FeeStrategy,
    private readonly startAtUtc: Date,
    private readonly endAtUtc: Date | null,
  ) {
    if (endAtUtc !== null && startAtUtc.getTime() > endAtUtc.getTime()) {
      throw new InvalidFeeWindowError(
        'Promotion startAtUtc must not be after endAtUtc',
      );
    }
  }

  calculate(amount: Money, at: Date): Money {
    if (isWithinWindow(at, this.startAtUtc, this.endAtUtc)) {
      return Money.of('0.00');
    }

    return this.normalStrategy.calculate(amount, at);
  }
}

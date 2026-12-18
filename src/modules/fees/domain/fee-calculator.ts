import Decimal from 'decimal.js';
import { DomainError } from '../../../shared/errors';
import { Money } from '../../../shared/money';

export interface FeeWindowConfig {
  readonly startAtUtc?: Date;
  readonly endAtUtc?: Date | null;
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

export interface FeeTierConfig {
  readonly upToAmount: Money | null;
  readonly fee: Money;
}

export interface TieredFeeRuleConfig extends FeeWindowConfig {
  readonly type: 'TIERED';
  readonly tiers: readonly FeeTierConfig[];
}

export type BillerFeeRuleConfig =
  | FixedFeeRuleConfig
  | PercentageFeeRuleConfig
  | TieredFeeRuleConfig;

export interface PromotionConfig {
  readonly billerCode: string;
  readonly startAtUtc: Date;
  readonly endAtUtc: Date | null;
}

export interface FeeCalculationConfig {
  readonly rulesByBiller: Readonly<Record<string, BillerFeeRuleConfig>>;
  readonly promotion?: PromotionConfig;
}

export interface CalculateFeeInput {
  readonly billerCode: string;
  readonly amount: Money;
  readonly at: Date;
}

export class UnknownBillerFeeRuleError extends DomainError {
  constructor(message = 'Unknown biller fee rule') {
    super('UNKNOWN_BILLER_FEE_RULE', message);
  }
}

export class InvalidFeeWindowError extends DomainError {
  constructor(message = 'Invalid fee window') {
    super('INVALID_FEE_WINDOW', message);
  }
}

function toPercentageFactor(percentage: string | number): string {
  return new Decimal(String(percentage)).div(100).toFixed();
}

export function isWithinWindow(
  at: Date,
  startAtUtc: Date,
  endAtUtc: Date | null,
): boolean {
  const time = at.getTime();
  if (time < startAtUtc.getTime()) {
    return false;
  }
  if (endAtUtc !== null && time >= endAtUtc.getTime()) {
    return false;
  }
  return true;
}

export function calculateFee(
  input: CalculateFeeInput,
  config: FeeCalculationConfig,
): Money {
  if (!Object.hasOwn(config.rulesByBiller, input.billerCode)) {
    throw new UnknownBillerFeeRuleError(
      `No fee rule configured for biller ${input.billerCode}`,
    );
  }

  const rule = config.rulesByBiller[input.billerCode];
  const promotion = config.promotion;

  if (
    promotion &&
    promotion.endAtUtc !== null &&
    promotion.startAtUtc.getTime() > promotion.endAtUtc.getTime()
  ) {
    throw new InvalidFeeWindowError(
      'Promotion startAtUtc must not be after endAtUtc',
    );
  }

  if (
    promotion &&
    promotion.billerCode === input.billerCode &&
    isWithinWindow(input.at, promotion.startAtUtc, promotion.endAtUtc)
  ) {
    return Money.of('0.00');
  }

  if (rule.type === 'FIXED') {
    return rule.amount;
  }

  if (rule.type === 'PERCENTAGE') {
    const calculated = input.amount.multiply(
      toPercentageFactor(rule.percentage),
    );
    return calculated.isLessThan(rule.minFee) ? rule.minFee : calculated;
  }

  for (const tier of rule.tiers) {
    if (
      tier.upToAmount === null ||
      input.amount.isLessThanOrEqual(tier.upToAmount)
    ) {
      return tier.fee;
    }
  }

  throw new Error(`No matching fee tier for biller ${input.billerCode}`);
}

export function calculateCommission(
  fee: Money,
  commissionPercentage: string | number,
): Money {
  return fee.multiply(toPercentageFactor(commissionPercentage));
}

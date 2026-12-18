import { DomainError } from '../../../shared/errors';
import type { Money } from '../../../shared/money';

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

export function isWithinWindow(
  _at: Date,
  _startAtUtc: Date,
  _endAtUtc: Date | null,
): boolean {
  throw new Error('not implemented');
}

export function calculateFee(
  _input: CalculateFeeInput,
  _config: FeeCalculationConfig,
): Money {
  throw new Error('not implemented');
}

export function calculateCommission(
  _fee: Money,
  _commissionPercentage: string | number,
): Money {
  throw new Error('not implemented');
}

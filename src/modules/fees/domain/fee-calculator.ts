import type { Money } from '../../../shared/money';
import {
  FeeStrategySelector,
  type FeeCalculationConfig,
} from './fee-strategy-selector';

export { calculateCommission } from './commission';
export {
  FixedFeeStrategy,
  PercentageFeeStrategy,
  PromotionFeeStrategy,
  TieredFeeStrategy,
  type BillerFeeRuleConfig,
  type FeeStrategy,
  type FeeTierConfig,
  type FixedFeeRuleConfig,
  type PercentageFeeRuleConfig,
  type TieredFeeRuleConfig,
} from './fee-strategy';
export {
  FeeStrategySelector,
  UnknownBillerFeeRuleError,
  type FeeCalculationConfig,
  type PromotionConfig,
} from './fee-strategy-selector';
export {
  InvalidFeeWindowError,
  isWithinWindow,
  type FeeWindowConfig,
} from './fee-window';

export interface CalculateFeeInput {
  readonly billerCode: string;
  readonly amount: Money;
  readonly at: Date;
}

const defaultSelector = new FeeStrategySelector();

export function calculateFee(
  input: CalculateFeeInput,
  config: FeeCalculationConfig,
): Money {
  const strategy = defaultSelector.select(input.billerCode, config);
  return strategy.calculate(input.amount, input.at);
}

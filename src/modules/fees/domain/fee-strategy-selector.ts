import { DomainError } from '../../../shared/errors';
import {
  FixedFeeStrategy,
  PercentageFeeStrategy,
  PromotionFeeStrategy,
  TieredFeeStrategy,
  type BillerFeeRuleConfig,
  type FeeStrategy,
} from './fee-strategy';
import { InvalidFeeWindowError } from './fee-window';

export interface PromotionConfig {
  readonly billerCode: string;
  readonly startAtUtc: Date;
  readonly endAtUtc: Date | null;
}

export interface FeeCalculationConfig {
  readonly rulesByBiller: Readonly<Record<string, BillerFeeRuleConfig>>;
  readonly promotion?: PromotionConfig;
}

export class UnknownBillerFeeRuleError extends DomainError {
  constructor(message = 'Unknown biller fee rule') {
    super('UNKNOWN_BILLER_FEE_RULE', message);
  }
}

export class FeeStrategySelector {
  select(billerCode: string, config: FeeCalculationConfig): FeeStrategy {
    if (!Object.hasOwn(config.rulesByBiller, billerCode)) {
      throw new UnknownBillerFeeRuleError(
        `No fee rule configured for biller ${billerCode}`,
      );
    }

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

    const rule = config.rulesByBiller[billerCode];
    const normalStrategy = this.createRuleStrategy(billerCode, rule);

    if (promotion && promotion.billerCode === billerCode) {
      return new PromotionFeeStrategy(
        normalStrategy,
        promotion.startAtUtc,
        promotion.endAtUtc,
      );
    }

    return normalStrategy;
  }

  private createRuleStrategy(
    billerCode: string,
    rule: BillerFeeRuleConfig,
  ): FeeStrategy {
    switch (rule.type) {
      case 'FIXED':
        return new FixedFeeStrategy(rule.amount);
      case 'PERCENTAGE':
        return new PercentageFeeStrategy(rule.percentage, rule.minFee);
      case 'TIERED':
        return new TieredFeeStrategy(billerCode, rule.tiers);
    }
  }
}

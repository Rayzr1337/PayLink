import { BusinessRuleError } from '../../../shared/errors';
import {
  isWithinWindow,
  type BillerFeeRuleConfig,
  type FeeCalculationConfig,
  type PromotionConfig,
} from '../domain/fee-calculator';
import { codeToBillerName } from './biller-code';
import type { FeeRuleData, FeeTierData } from './fee-rule.repository';

export function sortAndValidateFeeTiers<T extends FeeTierData>(
  tiers: readonly T[],
): T[] {
  const sorted = [...tiers].sort((a, b) => {
    if (a.upToAmount === null && b.upToAmount === null) {
      return 0;
    }
    if (a.upToAmount === null) {
      return 1;
    }
    if (b.upToAmount === null) {
      return -1;
    }
    if (a.upToAmount.isLessThan(b.upToAmount)) {
      return -1;
    }
    if (a.upToAmount.isGreaterThan(b.upToAmount)) {
      return 1;
    }
    return 0;
  });

  if (sorted.length === 0 || sorted[sorted.length - 1].upToAmount !== null) {
    throw new BusinessRuleError(
      'INVALID_TIERED_FEE_RULE',
      'Tiered fee rule must end with an open-ended tier (upToAmount: null)',
    );
  }

  return sorted;
}

export function buildFeeCalculationConfig(
  billerCode: string,
  rules: readonly FeeRuleData[],
  at: Date,
): FeeCalculationConfig {
  const normalizedCode = codeToBillerName(billerCode);

  const activeBillerRules = rules.filter(
    (rule) =>
      rule.billerId !== null &&
      rule.billerServiceId === null &&
      codeToBillerName(rule.billerName) === normalizedCode &&
      isWithinWindow(at, rule.startAtUtc, rule.endAtUtc),
  );

  const normalRule = pickLatestByStart(
    activeBillerRules.filter((rule) => rule.type !== 'PROMOTION'),
  );
  if (!normalRule) {
    return { rulesByBiller: {} };
  }

  const promotionRule = pickLatestByStart(
    activeBillerRules.filter((rule) => rule.type === 'PROMOTION'),
  );

  const promotion: PromotionConfig | undefined = promotionRule
    ? {
        billerCode: normalizedCode,
        startAtUtc: promotionRule.startAtUtc,
        endAtUtc: promotionRule.endAtUtc,
      }
    : undefined;

  return {
    rulesByBiller: {
      [normalizedCode]: toDomainRuleConfig(normalRule),
    },
    ...(promotion ? { promotion } : {}),
  };
}

function pickLatestByStart(rules: readonly FeeRuleData[]): FeeRuleData | null {
  if (rules.length === 0) {
    return null;
  }

  return rules.reduce((latest, candidate) =>
    candidate.startAtUtc.getTime() > latest.startAtUtc.getTime()
      ? candidate
      : latest,
  );
}

function toDomainRuleConfig(rule: FeeRuleData): BillerFeeRuleConfig {
  switch (rule.type) {
    case 'FIXED':
      return {
        type: 'FIXED',
        amount: rule.amount,
      };
    case 'PERCENTAGE':
      return {
        type: 'PERCENTAGE',
        percentage: rule.percentage,
        minFee: rule.minFee,
      };
    case 'TIERED':
      return {
        type: 'TIERED',
        tiers: sortAndValidateFeeTiers(rule.tiers).map((tier) => ({
          upToAmount: tier.upToAmount,
          fee: tier.fee,
        })),
      };
    case 'PROMOTION':
      throw new BusinessRuleError(
        'INVALID_FEE_RULE',
        'PROMOTION cannot be used as a normal biller fee rule',
      );
  }
}

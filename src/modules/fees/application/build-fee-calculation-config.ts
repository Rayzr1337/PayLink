import {
  isWithinWindow,
  type FeeCalculationConfig,
  type PromotionConfig,
} from '../domain/fee-calculator';
import { codeToBillerName } from './biller-code';
import { toDomainRuleConfig } from './fee-domain-rule.mapper';
import type { FeeRuleData } from './fee-rule.repository';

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

import type {
  FraudConfig,
  FraudContext,
  FraudRule,
  FraudRuleResult,
} from './fraud-rule';

/** Rejects when today's UTC spend plus the current bill and fee exceeds the daily limit. */
export class DailyLimitRule implements FraudRule {
  check(context: FraudContext, _config?: FraudConfig): FraudRuleResult {
    const projectedTotal = context.spentToday
      .add(context.billAmount)
      .add(context.fee);

    if (projectedTotal.isGreaterThan(context.limits.daily)) {
      return {
        passed: false,
        rule: 'DailyLimitRule',
        reason: 'Daily payment limit exceeded',
      };
    }

    return { passed: true };
  }
}

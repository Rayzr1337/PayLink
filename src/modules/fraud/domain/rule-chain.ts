import type {
  FraudConfig,
  FraudContext,
  FraudRule,
  FraudRuleResult,
} from './fraud-rule';

/** Evaluates an ordered list of FraudRules and stops at the first failure. */
export class RuleChain {
  constructor(private readonly rules: readonly FraudRule[]) {}

  check(context: FraudContext, config: FraudConfig): FraudRuleResult {
    for (const rule of this.rules) {
      const result = rule.check(context, config);
      if (!result.passed) {
        return result;
      }
    }

    return { passed: true };
  }
}

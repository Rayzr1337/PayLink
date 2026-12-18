import type {
  FraudConfig,
  FraudContext,
  FraudRule,
  FraudRuleResult,
} from './fraud-rule';

/** Rejects requests when the user is blocked by support or an active velocity block. */
export class BlockedAccountRule implements FraudRule {
  check(context: FraudContext, _config?: FraudConfig): FraudRuleResult {
    if (context.blockedBySupport) {
      return {
        passed: false,
        rule: 'BlockedAccountRule',
        reason: 'Account is blocked by support',
      };
    }

    if (
      context.blockedUntil !== null &&
      context.at.getTime() < context.blockedUntil.getTime()
    ) {
      return {
        passed: false,
        rule: 'BlockedAccountRule',
        reason: 'Account is temporarily blocked',
      };
    }

    return { passed: true };
  }
}

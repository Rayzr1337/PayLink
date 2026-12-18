import type {
  FraudConfig,
  FraudContext,
  FraudRule,
  FraudRuleResult,
} from './fraud-rule';

/** Enforces minimum billAmount and maximum (billAmount + fee) single-payment limits. */
export class SinglePaymentRule implements FraudRule {
  check(context: FraudContext, _config?: FraudConfig): FraudRuleResult {
    if (context.billAmount.isLessThan(context.limits.minSingle)) {
      return {
        passed: false,
        rule: 'SinglePaymentRule',
        reason: 'Bill amount is below minimum single payment limit',
      };
    }

    const total = context.billAmount.add(context.fee);
    if (total.isGreaterThan(context.limits.maxSingle)) {
      return {
        passed: false,
        rule: 'SinglePaymentRule',
        reason: 'Total amount exceeds maximum single payment limit',
      };
    }

    return { passed: true };
  }
}

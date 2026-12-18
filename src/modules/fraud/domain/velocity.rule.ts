import type {
  FraudConfig,
  FraudContext,
  FraudRule,
  FraudRuleResult,
} from './fraud-rule';

/** Rejects and requests a temporary block when attempt velocity exceeds the configured maximum. */
export class VelocityRule implements FraudRule {
  check(context: FraudContext, config: FraudConfig): FraudRuleResult {
    if (context.attemptsInWindow > config.velocityMaxAttempts) {
      const blockUntil = new Date(
        context.at.getTime() + config.velocityBlockMinutes * 60 * 1000,
      );
      return {
        passed: false,
        rule: 'VelocityRule',
        reason: `Exceeded ${config.velocityMaxAttempts} attempts in ${config.velocityWindowSeconds} seconds`,
        blockUntil,
      };
    }

    return { passed: true };
  }
}

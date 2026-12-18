import { BlockedAccountRule } from './blocked-account.rule';
import { DailyLimitRule } from './daily-limit.rule';
import type {
  FraudConfig,
  FraudContext,
  FraudRuleResult,
} from './fraud-rule';
import { RuleChain } from './rule-chain';
import { SinglePaymentRule } from './single-payment.rule';
import { VelocityRule } from './velocity.rule';

export { BlockedAccountRule } from './blocked-account.rule';
export { DailyLimitRule } from './daily-limit.rule';
export {
  type FraudConfig,
  type FraudContext,
  type FraudLimits,
  type FraudRule,
  type FraudRuleResult,
} from './fraud-rule';
export { RuleChain } from './rule-chain';
export { SinglePaymentRule } from './single-payment.rule';
export { VelocityRule } from './velocity.rule';

const blockedAccountRule = new BlockedAccountRule();
const velocityRule = new VelocityRule();
const dailyLimitRule = new DailyLimitRule();
const singlePaymentRule = new SinglePaymentRule();

const defaultChain = new RuleChain([
  blockedAccountRule,
  velocityRule,
  dailyLimitRule,
  singlePaymentRule,
]);

export function checkBlockedAccount(context: FraudContext): FraudRuleResult {
  return blockedAccountRule.check(context);
}

export function checkVelocity(
  context: FraudContext,
  config: FraudConfig,
): FraudRuleResult {
  return velocityRule.check(context, config);
}

export function checkDailyLimit(context: FraudContext): FraudRuleResult {
  return dailyLimitRule.check(context);
}

export function checkSinglePayment(context: FraudContext): FraudRuleResult {
  return singlePaymentRule.check(context);
}

export function evaluateFraud(
  context: FraudContext,
  config: FraudConfig,
): FraudRuleResult {
  return defaultChain.check(context, config);
}

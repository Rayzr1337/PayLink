import type { Money } from '../../../shared/money';

export interface FraudLimits {
  readonly daily: Money;
  readonly minSingle: Money;
  readonly maxSingle: Money;
}

export interface FraudContext {
  readonly userId: string;
  readonly billAmount: Money;
  readonly fee: Money;
  readonly at: Date;
  readonly attemptsInWindow: number;
  readonly spentToday: Money;
  readonly verificationLevel: 'BASIC' | 'VERIFIED';
  readonly blockedUntil: Date | null;
  readonly blockedBySupport: boolean;
  readonly limits: FraudLimits;
}

export interface FraudConfig {
  readonly velocityWindowSeconds: number;
  readonly velocityMaxAttempts: number;
  readonly velocityBlockMinutes: number;
}

export type FraudRuleResult =
  | { readonly passed: true }
  | {
      readonly passed: false;
      readonly rule: string;
      readonly reason: string;
      readonly blockUntil?: Date;
    };

export interface FraudRule {
  check(context: FraudContext, config: FraudConfig): FraudRuleResult;
}

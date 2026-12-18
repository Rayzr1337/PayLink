import type { Money } from '../../../shared/money';

export type FeeRuleTypeValue = 'FIXED' | 'PERCENTAGE' | 'TIERED' | 'PROMOTION';
export type VerificationLevelValue = 'BASIC' | 'VERIFIED';

export interface FeeTierData {
  readonly feeTierId?: string;
  readonly upToAmount: Money | null;
  readonly fee: Money;
}

export interface BaseFeeRuleData {
  readonly feeRuleId: string;
  readonly billerId: string | null;
  readonly billerServiceId: string | null;
  readonly billerName: string;
  readonly minFee: Money;
  readonly startAtUtc: Date;
  readonly endAtUtc: Date | null;
  readonly tiers: readonly FeeTierData[];
}

export type FeeRuleData =
  | (BaseFeeRuleData & {
      readonly type: 'FIXED';
      readonly amount: Money;
    })
  | (BaseFeeRuleData & {
      readonly type: 'PERCENTAGE';
      readonly percentage: string;
    })
  | (BaseFeeRuleData & {
      readonly type: 'TIERED';
    })
  | (BaseFeeRuleData & {
      readonly type: 'PROMOTION';
    });

export interface LimitConfigData {
  readonly limitConfigId: string;
  readonly verificationLevel: VerificationLevelValue;
  readonly dailyLimit: Money;
  readonly minSinglePayment: Money;
  readonly maxSinglePayment: Money;
}

export type UpdateFeeRuleInput =
  | {
      readonly feeRuleId: string;
      readonly type: 'FIXED';
      readonly amount: Money;
      readonly minFee: Money;
      readonly startAtUtc: Date;
      readonly endAtUtc: Date | null;
    }
  | {
      readonly feeRuleId: string;
      readonly type: 'PERCENTAGE';
      readonly percentage: string;
      readonly minFee: Money;
      readonly startAtUtc: Date;
      readonly endAtUtc: Date | null;
    }
  | {
      readonly feeRuleId: string;
      readonly type: 'TIERED';
      readonly minFee: Money;
      readonly startAtUtc: Date;
      readonly endAtUtc: Date | null;
      readonly tiers: readonly FeeTierData[];
    }
  | {
      readonly feeRuleId: string;
      readonly type: 'PROMOTION';
      readonly minFee: Money;
      readonly startAtUtc: Date;
      readonly endAtUtc: Date | null;
    };

export interface UpdateLimitConfigInput {
  readonly verificationLevel: VerificationLevelValue;
  readonly dailyLimit: Money;
  readonly minSinglePayment: Money;
  readonly maxSinglePayment: Money;
}

export interface FeeRuleRepository {
  findBillerRulesByBillerName(billerName: string): Promise<FeeRuleData[]>;
  findAllBillerRules(): Promise<FeeRuleData[]>;
  findFeeRuleById(feeRuleId: string): Promise<FeeRuleData | null>;
  updateFeeRule(input: UpdateFeeRuleInput): Promise<FeeRuleData>;
  findLimitConfig(
    verificationLevel: VerificationLevelValue,
  ): Promise<LimitConfigData | null>;
  findAllLimitConfigs(): Promise<LimitConfigData[]>;
  updateLimitConfig(input: UpdateLimitConfigInput): Promise<LimitConfigData>;
}

export const FEE_RULE_REPOSITORY = Symbol('FEE_RULE_REPOSITORY');

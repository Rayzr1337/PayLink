import type {
  FeeRuleTypeValue,
  VerificationLevelValue,
} from '../application/fee-rule.repository';

export interface FeeTierDto {
  readonly upToAmount: string | null;
  readonly fee: string;
}

export interface FeeRuleResponseDto {
  readonly feeRuleId: string;
  readonly billerId: string | null;
  readonly billerName: string;
  readonly type: FeeRuleTypeValue;
  readonly value: string;
  readonly minFee: string;
  readonly startAtUtc: string;
  readonly endAtUtc: string | null;
  readonly tiers: readonly FeeTierDto[];
}

export interface UpdateFeeRuleDto {
  readonly feeRuleId: string;
  readonly type: FeeRuleTypeValue;
  readonly value: string;
  readonly minFee: string;
  readonly startAtUtc: string;
  readonly endAtUtc: string | null;
  readonly tiers?: readonly FeeTierDto[];
  readonly reason: string;
}

export interface LimitConfigResponseDto {
  readonly limitConfigId: string;
  readonly verificationLevel: VerificationLevelValue;
  readonly dailyLimit: string;
  readonly minSinglePayment: string;
  readonly maxSinglePayment: string;
}

export interface UpdateLimitConfigDto {
  readonly verificationLevel: VerificationLevelValue;
  readonly dailyLimit: string;
  readonly minSinglePayment: string;
  readonly maxSinglePayment: string;
  readonly reason: string;
}

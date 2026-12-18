import type {
  FeeRuleData,
  LimitConfigData,
} from '../application/fee-rule.repository';
import { formatFeeRuleValue } from '../application/fee-rule-value';
import type {
  FeeRuleResponseDto,
  LimitConfigResponseDto,
} from './admin-fees.dto';

export function toFeeRuleResponseDto(rule: FeeRuleData): FeeRuleResponseDto {
  return {
    feeRuleId: rule.feeRuleId,
    billerId: rule.billerId,
    billerName: rule.billerName,
    type: rule.type,
    value: formatFeeRuleValue(rule),
    minFee: rule.minFee.toString(),
    startAtUtc: rule.startAtUtc.toISOString(),
    endAtUtc: rule.endAtUtc ? rule.endAtUtc.toISOString() : null,
    tiers: rule.tiers.map((tier) => ({
      upToAmount: tier.upToAmount === null ? null : tier.upToAmount.toString(),
      fee: tier.fee.toString(),
    })),
  };
}

export function toFeeRuleResponseDtos(
  rules: readonly FeeRuleData[],
): FeeRuleResponseDto[] {
  return rules.map(toFeeRuleResponseDto);
}

export function toLimitConfigResponseDto(
  limit: LimitConfigData,
): LimitConfigResponseDto {
  return {
    limitConfigId: limit.limitConfigId,
    verificationLevel: limit.verificationLevel,
    dailyLimit: limit.dailyLimit.toString(),
    minSinglePayment: limit.minSinglePayment.toString(),
    maxSinglePayment: limit.maxSinglePayment.toString(),
  };
}

export function toLimitConfigResponseDtos(
  limits: readonly LimitConfigData[],
): LimitConfigResponseDto[] {
  return limits.map(toLimitConfigResponseDto);
}

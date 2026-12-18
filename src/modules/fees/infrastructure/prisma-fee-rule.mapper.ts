import { BusinessRuleError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import {
  buildFeeCalculationConfig,
  sortAndValidateFeeTiers,
} from '../application/build-fee-calculation-config';
import type {
  FeeRuleData,
  FeeRuleTypeValue,
  FeeTierData,
  LimitConfigData,
  VerificationLevelValue,
} from '../application/fee-rule.repository';
import type { FeeCalculationConfig } from '../domain/fee-calculator';

export interface DecimalLike {
  toString(): string;
}

export interface PrismaFeeTierRow {
  readonly feeTierId: string;
  readonly feeRuleId: string;
  readonly upToAmount: DecimalLike | null;
  readonly fee: DecimalLike;
}

export interface PrismaFeeRuleRow {
  readonly feeRuleId: string;
  readonly billerId: string | null;
  readonly billerServiceId: string | null;
  readonly type: FeeRuleTypeValue;
  readonly value: DecimalLike;
  readonly minFee: DecimalLike;
  readonly startAtUtc: Date;
  readonly endAtUtc: Date | null;
  readonly biller: { readonly name: string } | null;
  readonly tiers: readonly PrismaFeeTierRow[];
}

export interface PrismaLimitConfigRow {
  readonly limitConfigId: string;
  readonly verificationLevel: VerificationLevelValue;
  readonly dailyLimit: DecimalLike;
  readonly minSinglePayment: DecimalLike;
  readonly maxSinglePayment: DecimalLike;
}

export function mapPrismaFeeRuleToData(row: PrismaFeeRuleRow): FeeRuleData {
  const tiers: FeeTierData[] = row.tiers.map((tier) => ({
    feeTierId: tier.feeTierId,
    upToAmount: tier.upToAmount === null ? null : Money.of(tier.upToAmount),
    fee: Money.of(tier.fee),
  }));

  const sortedTiers =
    row.type === 'TIERED' ? sortAndValidateFeeTiers(tiers) : tiers;

  const base = {
    feeRuleId: row.feeRuleId,
    billerId: row.billerId,
    billerServiceId: row.billerServiceId,
    billerName: row.biller?.name ?? '',
    minFee: Money.of(row.minFee),
    startAtUtc: row.startAtUtc,
    endAtUtc: row.endAtUtc,
    tiers: sortedTiers,
  };

  switch (row.type) {
    case 'FIXED':
      return {
        ...base,
        type: 'FIXED',
        amount: Money.of(row.value),
      };
    case 'PERCENTAGE':
      return {
        ...base,
        type: 'PERCENTAGE',
        percentage: row.value.toString(),
      };
    case 'TIERED':
      return {
        ...base,
        type: 'TIERED',
      };
    case 'PROMOTION':
      return {
        ...base,
        type: 'PROMOTION',
      };
    default:
      throw new BusinessRuleError(
        'INVALID_FEE_RULE',
        `Unsupported fee rule type: ${String(row.type)}`,
      );
  }
}

export function mapPrismaFeeRulesToCalculationConfig(
  billerCode: string,
  rows: readonly PrismaFeeRuleRow[],
  at: Date,
): FeeCalculationConfig {
  const billerLevelRules = rows
    .filter((row) => row.billerId !== null && row.billerServiceId === null)
    .map(mapPrismaFeeRuleToData);

  return buildFeeCalculationConfig(billerCode, billerLevelRules, at);
}

export function mapPrismaLimitConfigToData(
  row: PrismaLimitConfigRow,
): LimitConfigData {
  return {
    limitConfigId: row.limitConfigId,
    verificationLevel: row.verificationLevel,
    dailyLimit: Money.of(row.dailyLimit),
    minSinglePayment: Money.of(row.minSinglePayment),
    maxSinglePayment: Money.of(row.maxSinglePayment),
  };
}

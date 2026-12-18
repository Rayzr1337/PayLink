import type { FeeCalculationConfig } from '../domain/fee-calculator';
import type {
  FeeRuleData,
  FeeRuleTypeValue,
  LimitConfigData,
  VerificationLevelValue,
} from '../application/fee-rule.repository';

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

export function mapPrismaFeeRuleToData(_row: PrismaFeeRuleRow): FeeRuleData {
  throw new Error('Not implemented');
}

export function mapPrismaFeeRulesToCalculationConfig(
  _billerCode: string,
  _rows: readonly PrismaFeeRuleRow[],
  _at: Date,
): FeeCalculationConfig {
  throw new Error('Not implemented');
}

export function mapPrismaLimitConfigToData(
  _row: PrismaLimitConfigRow,
): LimitConfigData {
  throw new Error('Not implemented');
}

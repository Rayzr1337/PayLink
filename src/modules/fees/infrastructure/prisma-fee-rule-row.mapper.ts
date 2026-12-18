import { BusinessRuleError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { sortAndValidateFeeTiers } from '../application/fee-tier-sorting';
import type {
  FeeRuleData,
  FeeRuleTypeValue,
  FeeTierData,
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

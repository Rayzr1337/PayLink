import { Money } from '../../../shared/money';
import type {
  LimitConfigData,
  VerificationLevelValue,
} from '../application/fee-rule.repository';
import type { DecimalLike } from './prisma-fee-rule-row.mapper';

export interface PrismaLimitConfigRow {
  readonly limitConfigId: string;
  readonly verificationLevel: VerificationLevelValue;
  readonly dailyLimit: DecimalLike;
  readonly minSinglePayment: DecimalLike;
  readonly maxSinglePayment: DecimalLike;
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

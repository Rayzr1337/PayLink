import { buildFeeCalculationConfig } from '../application/build-fee-calculation-config';
import type { FeeCalculationConfig } from '../domain/fee-calculator';
import {
  mapPrismaFeeRuleToData,
  type PrismaFeeRuleRow,
} from './prisma-fee-rule-row.mapper';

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

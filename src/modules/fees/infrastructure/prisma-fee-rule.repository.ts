import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  FeeRuleData,
  FeeRuleRepository,
  LimitConfigData,
  UpdateFeeRuleInput,
  UpdateLimitConfigInput,
  VerificationLevelValue,
} from '../application/fee-rule.repository';
import {
  mapPrismaFeeRuleToData,
  mapPrismaLimitConfigToData,
} from './prisma-fee-rule.mapper';

@Injectable()
export class PrismaFeeRuleRepository implements FeeRuleRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findBillerRulesByBillerName(
    billerName: string,
  ): Promise<FeeRuleData[]> {
    const rows = await this.prisma.feeRule.findMany({
      where: {
        billerId: { not: null },
        billerServiceId: null,
        biller: {
          name: {
            equals: billerName,
            mode: 'insensitive',
          },
        },
      },
      include: {
        biller: { select: { name: true } },
        tiers: true,
      },
      orderBy: { startAtUtc: 'asc' },
    });

    return rows.map(mapPrismaFeeRuleToData);
  }

  async findAllBillerRules(): Promise<FeeRuleData[]> {
    const rows = await this.prisma.feeRule.findMany({
      where: {
        billerId: { not: null },
        billerServiceId: null,
      },
      include: {
        biller: { select: { name: true } },
        tiers: true,
      },
      orderBy: { startAtUtc: 'asc' },
    });

    return rows.map(mapPrismaFeeRuleToData);
  }

  async findFeeRuleById(feeRuleId: string): Promise<FeeRuleData | null> {
    const row = await this.prisma.feeRule.findUnique({
      where: { feeRuleId },
      include: {
        biller: { select: { name: true } },
        tiers: true,
      },
    });

    return row ? mapPrismaFeeRuleToData(row) : null;
  }

  async updateFeeRule(input: UpdateFeeRuleInput): Promise<FeeRuleData> {
    const updatedRow = await this.prisma.$transaction(async (tx) => {
      await tx.feeTier.deleteMany({
        where: { feeRuleId: input.feeRuleId },
      });

      if (input.type === 'TIERED') {
        await tx.feeTier.createMany({
          data: input.tiers.map((tier) => ({
            feeRuleId: input.feeRuleId,
            upToAmount:
              tier.upToAmount === null ? null : tier.upToAmount.toString(),
            fee: tier.fee.toString(),
          })),
        });
      }

      const value =
        input.type === 'FIXED'
          ? input.amount.toString()
          : input.type === 'PERCENTAGE'
            ? input.percentage
            : '0.00';

      return tx.feeRule.update({
        where: { feeRuleId: input.feeRuleId },
        data: {
          type: input.type,
          value,
          minFee: input.minFee.toString(),
          startAtUtc: input.startAtUtc,
          endAtUtc: input.endAtUtc,
        },
        include: {
          biller: { select: { name: true } },
          tiers: true,
        },
      });
    });

    return mapPrismaFeeRuleToData(updatedRow);
  }

  async findLimitConfig(
    verificationLevel: VerificationLevelValue,
  ): Promise<LimitConfigData | null> {
    const row = await this.prisma.limitConfig.findUnique({
      where: { verificationLevel },
    });

    return row ? mapPrismaLimitConfigToData(row) : null;
  }

  async findAllLimitConfigs(): Promise<LimitConfigData[]> {
    const rows = await this.prisma.limitConfig.findMany();
    return rows.map(mapPrismaLimitConfigToData);
  }

  async updateLimitConfig(
    input: UpdateLimitConfigInput,
  ): Promise<LimitConfigData> {
    const row = await this.prisma.limitConfig.update({
      where: { verificationLevel: input.verificationLevel },
      data: {
        dailyLimit: input.dailyLimit.toString(),
        minSinglePayment: input.minSinglePayment.toString(),
        maxSinglePayment: input.maxSinglePayment.toString(),
      },
    });

    return mapPrismaLimitConfigToData(row);
  }
}

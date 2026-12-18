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

@Injectable()
export class PrismaFeeRuleRepository implements FeeRuleRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findBillerRulesByBillerName(
    _billerName: string,
  ): Promise<FeeRuleData[]> {
    throw new Error('Not implemented');
  }

  async findAllBillerRules(): Promise<FeeRuleData[]> {
    throw new Error('Not implemented');
  }

  async findFeeRuleById(_feeRuleId: string): Promise<FeeRuleData | null> {
    throw new Error('Not implemented');
  }

  async updateFeeRule(_input: UpdateFeeRuleInput): Promise<FeeRuleData> {
    throw new Error('Not implemented');
  }

  async findLimitConfig(
    _verificationLevel: VerificationLevelValue,
  ): Promise<LimitConfigData | null> {
    throw new Error('Not implemented');
  }

  async findAllLimitConfigs(): Promise<LimitConfigData[]> {
    throw new Error('Not implemented');
  }

  async updateLimitConfig(
    _input: UpdateLimitConfigInput,
  ): Promise<LimitConfigData> {
    throw new Error('Not implemented');
  }
}

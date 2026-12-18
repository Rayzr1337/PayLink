import {
  Body,
  Controller,
  Get,
  Headers,
  Put,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type {
  FeeRuleData,
  LimitConfigData,
} from '../application/fee-rule.repository';
import type {
  FeeRuleResponseDto,
  LimitConfigResponseDto,
  UpdateFeeRuleDto,
  UpdateLimitConfigDto,
} from './admin-fees.dto';
import { AdminFeesService } from './admin-fees.service';
import { AdminRoleGuard } from './admin-role.guard';
import { FeesDomainExceptionFilter } from './fees-domain-exception.filter';

@Controller('admin')
@UseGuards(AdminRoleGuard)
@UseFilters(FeesDomainExceptionFilter)
export class AdminFeesController {
  constructor(private readonly adminFeesService: AdminFeesService) {}

  @Get('fee-rules')
  async getFeeRules(): Promise<FeeRuleResponseDto[]> {
    const rules = await this.adminFeesService.listFeeRules();
    return rules.map(toFeeRuleResponseDto);
  }

  @Put('fee-rules')
  async putFeeRule(
    @Headers('x-user-id') actorId: string,
    @Body() dto: UpdateFeeRuleDto,
  ): Promise<FeeRuleResponseDto> {
    const updated = await this.adminFeesService.updateFeeRule(actorId, dto);
    return toFeeRuleResponseDto(updated);
  }

  @Get('limits')
  async getLimits(): Promise<LimitConfigResponseDto[]> {
    const limits = await this.adminFeesService.listLimitConfigs();
    return limits.map(toLimitConfigResponseDto);
  }

  @Put('limits')
  async putLimit(
    @Headers('x-user-id') actorId: string,
    @Body() dto: UpdateLimitConfigDto,
  ): Promise<LimitConfigResponseDto> {
    const updated = await this.adminFeesService.updateLimitConfig(actorId, dto);
    return toLimitConfigResponseDto(updated);
  }
}

function toFeeRuleResponseDto(rule: FeeRuleData): FeeRuleResponseDto {
  const value =
    rule.type === 'FIXED'
      ? rule.amount.toString()
      : rule.type === 'PERCENTAGE'
        ? rule.percentage
        : '0.00';

  return {
    feeRuleId: rule.feeRuleId,
    billerId: rule.billerId,
    billerName: rule.billerName,
    type: rule.type,
    value,
    minFee: rule.minFee.toString(),
    startAtUtc: rule.startAtUtc.toISOString(),
    endAtUtc: rule.endAtUtc ? rule.endAtUtc.toISOString() : null,
    tiers: rule.tiers.map((tier) => ({
      upToAmount: tier.upToAmount === null ? null : tier.upToAmount.toString(),
      fee: tier.fee.toString(),
    })),
  };
}

function toLimitConfigResponseDto(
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

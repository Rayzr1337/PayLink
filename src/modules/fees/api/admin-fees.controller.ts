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
  FeeRuleResponseDto,
  LimitConfigResponseDto,
  UpdateFeeRuleDto,
  UpdateLimitConfigDto,
} from './admin-fees.dto';
import {
  toFeeRuleResponseDto,
  toFeeRuleResponseDtos,
  toLimitConfigResponseDto,
  toLimitConfigResponseDtos,
} from './admin-fees.response';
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
    return toFeeRuleResponseDtos(await this.adminFeesService.listFeeRules());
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
    return toLimitConfigResponseDtos(
      await this.adminFeesService.listLimitConfigs(),
    );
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

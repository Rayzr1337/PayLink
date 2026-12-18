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
    throw new Error('Not implemented');
  }

  @Put('fee-rules')
  async putFeeRule(
    @Headers('x-user-id') _actorId: string,
    @Body() _dto: UpdateFeeRuleDto,
  ): Promise<FeeRuleResponseDto> {
    throw new Error('Not implemented');
  }

  @Get('limits')
  async getLimits(): Promise<LimitConfigResponseDto[]> {
    throw new Error('Not implemented');
  }

  @Put('limits')
  async putLimit(
    @Headers('x-user-id') _actorId: string,
    @Body() _dto: UpdateLimitConfigDto,
  ): Promise<LimitConfigResponseDto> {
    throw new Error('Not implemented');
  }
}

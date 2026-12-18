import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../accounts-wallet/api/auth/current-user.decorator';
import { AuthGuard } from '../../accounts-wallet/api/auth/auth.guard';
import { Roles } from '../../accounts-wallet/api/auth/roles.decorator';
import { RolesGuard } from '../../accounts-wallet/api/auth/roles.guard';
import type { UserRecord } from '../../accounts-wallet/application/ports/user-repository.port';
import {
  ReconciliationService,
  type ReconciliationReportResult,
} from '../application/reconciliation.service';
import { validateProcessSettlementFileBody } from './process-settlement-file.dto';
import { ReconciliationExceptionFilter } from './reconciliation-exception.filter';

@Controller('admin/reconciliation')
@UseGuards(AuthGuard, RolesGuard)
@UseFilters(ReconciliationExceptionFilter)
@Roles('ADMIN')
export class ReconciliationController {
  constructor(
    private readonly reconciliationService: ReconciliationService,
  ) {}

  @Post('settlement-files')
  async processSettlementFile(
    @Body() body: unknown,
    @CurrentUser() user: UserRecord,
  ): Promise<ReconciliationReportResult> {
    const input = validateProcessSettlementFileBody(body);
    return this.reconciliationService.processSettlementFile({
      billerCode: input.billerCode,
      date: input.date,
      csv: input.csv,
      actorId: user.userId,
    });
  }

  @Get('reports/:id')
  async getReport(@Param('id') id: string): Promise<ReconciliationReportResult> {
    return this.reconciliationService.getReport(id);
  }
}

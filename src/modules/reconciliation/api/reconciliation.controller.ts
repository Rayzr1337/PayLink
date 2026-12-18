import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import {
  ReconciliationService,
  type ReconciliationReportResult,
} from '../application/reconciliation.service';
import { AdminRoleGuard } from './admin-role.guard';
import { validateProcessSettlementFileBody } from './process-settlement-file.dto';
import { ReconciliationExceptionFilter } from './reconciliation-exception.filter';

@Controller('admin/reconciliation')
@UseGuards(AdminRoleGuard)
@UseFilters(ReconciliationExceptionFilter)
export class ReconciliationController {
  constructor(
    private readonly reconciliationService: ReconciliationService,
  ) {}

  @Post('settlement-files')
  async processSettlementFile(
    @Body() body: unknown,
    @Headers('x-user-id') userId: string,
  ): Promise<ReconciliationReportResult> {
    const input = validateProcessSettlementFileBody(body);
    return this.reconciliationService.processSettlementFile({
      billerCode: input.billerCode,
      date: input.date,
      csv: input.csv,
      actorId: userId,
    });
  }

  @Get('reports/:id')
  async getReport(@Param('id') id: string): Promise<ReconciliationReportResult> {
    return this.reconciliationService.getReport(id);
  }
}

import { Module } from '@nestjs/common';
import { SystemClock } from '../../shared/clock';
import { InProcessEventBus } from '../../shared/event-bus';
import { CLOCK_PORT, EVENT_BUS_PORT } from '../../shared/ports';
import { AdminRoleGuard } from './api/admin-role.guard';
import { ReconciliationController } from './api/reconciliation.controller';
import { ReconciliationExceptionFilter } from './api/reconciliation-exception.filter';
import { ReconciliationService } from './application/reconciliation.service';
import {
  RECONCILIATION_DIFFERENCE_REPOSITORY,
  RECONCILIATION_REPORT_REPOSITORY,
  SETTLEMENT_RECORD_REPOSITORY,
} from './application/reconciliation.repositories';
import { PrismaReconciliationDifferenceRepository } from './infrastructure/prisma-reconciliation-difference.repository';
import { PrismaReconciliationReportRepository } from './infrastructure/prisma-reconciliation-report.repository';
import { PrismaSettlementRecordRepository } from './infrastructure/prisma-settlement-record.repository';

@Module({
  controllers: [ReconciliationController],
  providers: [
    ReconciliationService,
    AdminRoleGuard,
    ReconciliationExceptionFilter,
    {
      provide: SETTLEMENT_RECORD_REPOSITORY,
      useClass: PrismaSettlementRecordRepository,
    },
    {
      provide: RECONCILIATION_REPORT_REPOSITORY,
      useClass: PrismaReconciliationReportRepository,
    },
    {
      provide: RECONCILIATION_DIFFERENCE_REPOSITORY,
      useClass: PrismaReconciliationDifferenceRepository,
    },
    { provide: EVENT_BUS_PORT, useClass: InProcessEventBus },
    { provide: CLOCK_PORT, useClass: SystemClock },
  ],
  exports: [ReconciliationService],
})
export class ReconciliationModule {}

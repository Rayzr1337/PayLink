import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { SystemClock } from '../../shared/clock';
import { EventBusModule } from '../../shared/event-bus.module';
import { CLOCK_PORT } from '../../shared/ports';
import { AccountsWalletModule } from '../accounts-wallet/accounts-wallet.module';
import { AuditModule } from '../audit/audit.module';
import { BillerCatalogModule } from '../biller-catalog/biller-catalog.module';
import { PaymentsModule } from '../payments/payments.module';
import { PaymentQueryModule } from '../payments/infrastructure/payment-query.module';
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
  imports: [
    PrismaModule,
    EventBusModule,
    AccountsWalletModule,
    AuditModule,
    BillerCatalogModule,
    PaymentsModule,
    PaymentQueryModule,
  ],
  controllers: [ReconciliationController],
  providers: [
    ReconciliationService,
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
    { provide: CLOCK_PORT, useClass: SystemClock },
  ],
  exports: [ReconciliationService],
})
export class ReconciliationModule {}

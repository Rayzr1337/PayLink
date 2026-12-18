import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { AccountsWalletModule } from './modules/accounts-wallet/accounts-wallet.module';
import { AuditModule } from './modules/audit/audit.module';
import { BillerIntegrationModule } from './modules/biller-integration/biller-integration.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ReconciliationModule } from './modules/reconciliation/reconciliation.module';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AccountsWalletModule,
    BillerIntegrationModule,
    NotificationsModule,
    PaymentsModule,
    ReconciliationModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}

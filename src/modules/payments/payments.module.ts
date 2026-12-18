import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { EventBusModule } from '../../shared/event-bus.module';
import { CLOCK_PORT } from '../../shared/ports';
import { SystemClock } from '../../shared/clock';
import { AccountsWalletModule } from '../accounts-wallet/accounts-wallet.module';
import { AuthGuard } from '../accounts-wallet/api/auth/auth.guard';
import { RolesGuard } from '../accounts-wallet/api/auth/roles.guard';
import { AuditModule } from '../audit/audit.module';
import { BillerGatewayModule } from '../biller-integration/biller-gateway.module';
import { BillerCatalogModule } from '../biller-catalog/biller-catalog.module';
import { FeesModule } from '../fees/fees.module';
import { FraudModule } from '../fraud/fraud.module';
import { PaymentService } from './application/payment-service';
import {
  PAYMENT_RESULT_PORT,
} from '../../shared/ports';
import { PAYMENT_REPOSITORY } from './application/payment-repository';
import { PaymentQueryModule } from './infrastructure/payment-query.module';
import { PrismaPaymentRepository } from './infrastructure/prisma-payment.repository';
import { PaymentsController } from './api/payments.controller';

@Module({
  imports: [
    PrismaModule,
    EventBusModule,
    PaymentQueryModule,
    AccountsWalletModule,
    AuditModule,
    BillerGatewayModule,
    BillerCatalogModule,
    FeesModule,
    FraudModule,
  ],
  controllers: [PaymentsController],
  providers: [
    PaymentService,
    AuthGuard,
    RolesGuard,
    { provide: CLOCK_PORT, useClass: SystemClock },
    { provide: PAYMENT_REPOSITORY, useClass: PrismaPaymentRepository },
    { provide: PAYMENT_RESULT_PORT, useExisting: PaymentService },
  ],
  exports: [
    EventBusModule,
    PaymentService,
    PAYMENT_REPOSITORY,
    PAYMENT_RESULT_PORT,
  ],
})
export class PaymentsModule {}
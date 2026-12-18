import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { CLOCK_PORT, EVENT_BUS_PORT } from '../../shared/ports';
import { InProcessEventBus } from '../../shared/event-bus';
import { SystemClock } from '../../shared/clock';
import { AccountsWalletModule } from '../accounts-wallet/accounts-wallet.module';
import { AuditModule } from '../audit/audit.module';
import { BillerCatalogModule } from '../biller-catalog/biller-catalog.module';
import { FeesModule } from '../fees/fees.module';
import { PaymentService } from './application/payment-service';
import {
  PAYMENT_QUERY_PORT,
  PAYMENT_RESULT_PORT,
} from '../../shared/ports';
import { PAYMENT_REPOSITORY } from './application/payment-repository';
import { PrismaPaymentQuery } from './infrastructure/prisma-payment-query';
import { PrismaPaymentRepository } from './infrastructure/prisma-payment.repository';
import { PaymentsController } from './api/payments.controller';

@Module({
  imports: [
    PrismaModule,
    AccountsWalletModule,
    AuditModule,
    BillerCatalogModule,
    FeesModule,
  ],
  controllers: [PaymentsController],
  providers: [
    PaymentService,
    { provide: CLOCK_PORT, useClass: SystemClock },
    { provide: EVENT_BUS_PORT, useClass: InProcessEventBus },
    { provide: PAYMENT_REPOSITORY, useClass: PrismaPaymentRepository },
    { provide: PAYMENT_QUERY_PORT, useClass: PrismaPaymentQuery },
    { provide: PAYMENT_RESULT_PORT, useExisting: PaymentService },
  ],
  exports: [
    EVENT_BUS_PORT,
    PaymentService,
    PAYMENT_REPOSITORY,
    PAYMENT_QUERY_PORT,
    PAYMENT_RESULT_PORT,
  ],
})
export class PaymentsModule {}
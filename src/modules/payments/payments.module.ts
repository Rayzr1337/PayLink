import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { PaymentService } from './application/payment-service';
import {
  PAYMENT_QUERY_PORT,
  PAYMENT_RESULT_PORT,
} from '../../shared/ports';
import { PAYMENT_REPOSITORY } from './application/payment-repository';
import { PrismaPaymentQuery } from './infrastructure/prisma-payment-query';
import { PrismaPaymentRepository } from './infrastructure/prisma-payment.repository';

@Module({
  imports: [PrismaModule],
  providers: [
    PaymentService,
    { provide: PAYMENT_REPOSITORY, useClass: PrismaPaymentRepository },
    { provide: PAYMENT_QUERY_PORT, useClass: PrismaPaymentQuery },
    { provide: PAYMENT_RESULT_PORT, useExisting: PaymentService },
  ],
  exports: [
    PaymentService,
    PAYMENT_REPOSITORY,
    PAYMENT_QUERY_PORT,
    PAYMENT_RESULT_PORT,
  ],
})
export class PaymentsModule {}
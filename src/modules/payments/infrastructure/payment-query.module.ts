import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { PAYMENT_QUERY_PORT } from '../../../shared/ports';
import { PrismaPaymentQuery } from './prisma-payment-query';
import { PrismaPaymentRepository } from './prisma-payment.repository';

@Module({
  imports: [PrismaModule],
  providers: [
    PrismaPaymentRepository,
    PrismaPaymentQuery,
    { provide: PAYMENT_QUERY_PORT, useExisting: PrismaPaymentQuery },
  ],
  exports: [PAYMENT_QUERY_PORT],
})
export class PaymentQueryModule {}

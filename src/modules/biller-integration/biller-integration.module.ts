import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { CallbacksController } from './api/callbacks.controller';
import { SCHEDULER_PORT } from './application/scheduler.port';
import { UnknownRetryService } from './application/unknown-retry.service';
import { TimeoutScheduler } from './infrastructure/timeout-scheduler';
import { BillerGatewayModule } from './biller-gateway.module';

@Module({
  imports: [BillerGatewayModule, PaymentsModule],
  controllers: [CallbacksController],
  providers: [
    TimeoutScheduler,
    {
      provide: SCHEDULER_PORT,
      useExisting: TimeoutScheduler,
    },
    UnknownRetryService,
  ],
  exports: [UnknownRetryService],
})
export class BillerIntegrationModule {}

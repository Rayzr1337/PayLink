import { Module } from '@nestjs/common';
import { BILLER_GATEWAY_PORT } from '../../shared';
import {
  BILLER_CONFIG,
  loadBillerConfig,
  type BillerConfig,
} from '../../shared/config/biller.config';
import { CallbacksController } from './api/callbacks.controller';
import {
  BILLER_ADAPTER_FACTORY,
  BillerGatewayService,
  createDefaultAdapterFactory,
} from './application/biller-gateway.service';
import { SCHEDULER_PORT } from './application/scheduler.port';
import { UnknownRetryService } from './application/unknown-retry.service';
import { TimeoutScheduler } from './infrastructure/timeout-scheduler';

@Module({
  controllers: [CallbacksController],
  providers: [
    {
      provide: BILLER_CONFIG,
      useFactory: (): BillerConfig => loadBillerConfig(),
    },
    {
      provide: BILLER_ADAPTER_FACTORY,
      useFactory: (config: BillerConfig) => createDefaultAdapterFactory(config),
      inject: [BILLER_CONFIG],
    },
    BillerGatewayService,
    {
      provide: BILLER_GATEWAY_PORT,
      useExisting: BillerGatewayService,
    },
    TimeoutScheduler,
    {
      provide: SCHEDULER_PORT,
      useExisting: TimeoutScheduler,
    },
    UnknownRetryService,
  ],
  exports: [BILLER_GATEWAY_PORT, UnknownRetryService],
})
export class BillerIntegrationModule {}

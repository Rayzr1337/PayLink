import { Module } from '@nestjs/common';
import { BILLER_GATEWAY_PORT } from '../../shared';
import {
  BILLER_CONFIG,
  loadBillerConfig,
  type BillerConfig,
} from '../../shared/config/biller.config';
import {
  BILLER_ADAPTER_FACTORY,
  BillerGatewayService,
  createDefaultAdapterFactory,
} from './application/biller-gateway.service';

@Module({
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
  ],
  exports: [BILLER_GATEWAY_PORT],
})
export class BillerGatewayModule {}

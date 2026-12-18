import { Inject, Injectable, Optional } from '@nestjs/common';
import type {
  BillerGatewayPort,
  BillerOutcome,
  Money,
  StatusQueryOutcome,
} from '../../../shared';
import {
  BILLER_CONFIG,
  loadBillerConfig,
  type BillerConfig,
} from '../../../shared/config/biller.config';
import { BillerAdapterFactory } from '../domain/biller-adapter.factory';
import { HttpTimeoutError } from '../domain/biller-adapter.interface';
import { AquaCoAdapter } from '../infrastructure/aquaco/aquaco.adapter';
import { ElectroCoAdapter } from '../infrastructure/electroco/electroco.adapter';
import { FetchBillerHttpClient } from '../infrastructure/fetch-biller-http-client';
import { TopUpNetAdapter } from '../infrastructure/topupnet/topupnet.adapter';

export const BILLER_ADAPTER_FACTORY = Symbol('BILLER_ADAPTER_FACTORY');

export function createDefaultAdapterFactory(
  config: BillerConfig,
): BillerAdapterFactory {
  // Each adapter gets its own HTTP client instance so a slow/down biller
  // never starves or cancels requests to healthy billers (NFR-3).
  return new BillerAdapterFactory([
    new ElectroCoAdapter(
      new FetchBillerHttpClient(config.timeoutMs),
      config.baseUrl,
      {
        version: config.electroCoApiVersion,
        secret: config.electroCoV2Secret,
      },
    ),
    new AquaCoAdapter(
      new FetchBillerHttpClient(config.timeoutMs),
      config.baseUrl,
    ),
    new TopUpNetAdapter(
      new FetchBillerHttpClient(config.timeoutMs),
      config.baseUrl,
      () => config.callbackBaseUrl,
    ),
  ]);
}

@Injectable()
export class BillerGatewayService implements BillerGatewayPort {
  private readonly factory: BillerAdapterFactory;

  constructor(
    @Optional() @Inject(BILLER_ADAPTER_FACTORY) factory?: BillerAdapterFactory,
    @Optional() @Inject(BILLER_CONFIG) config?: BillerConfig,
  ) {
    const resolvedConfig = config ?? loadBillerConfig();
    this.factory = factory ?? createDefaultAdapterFactory(resolvedConfig);
  }

  static fromConfig(config: BillerConfig): BillerGatewayService {
    return new BillerGatewayService(
      createDefaultAdapterFactory(config),
      config,
    );
  }

  async inquiry(input: {
    billerCode: string;
    fields: Record<string, string>;
  }): Promise<{ amountDue: Money }> {
    const adapter = this.factory.getAdapter(input.billerCode);
    return adapter.inquiry({ fields: input.fields });
  }

  async pay(input: {
    billerCode: string;
    reference: string;
    fields: Record<string, string>;
    amount: Money;
  }): Promise<{
    outcome: BillerOutcome;
    billerReference?: string;
    reason?: string;
  }> {
    const adapter = this.factory.getAdapter(input.billerCode);
    try {
      return await adapter.pay({
        reference: input.reference,
        fields: input.fields,
        amount: input.amount,
      });
    } catch (error) {
      if (error instanceof HttpTimeoutError) {
        return {
          outcome: 'TIMEOUT',
          reason: error.message,
        };
      }
      throw error;
    }
  }

  async queryStatus(input: {
    billerCode: string;
    reference: string;
  }): Promise<{ outcome: StatusQueryOutcome }> {
    const adapter = this.factory.getAdapter(input.billerCode);
    try {
      return await adapter.queryStatus({ reference: input.reference });
    } catch (error) {
      if (error instanceof HttpTimeoutError) {
        return { outcome: 'PENDING' };
      }
      throw error;
    }
  }
}

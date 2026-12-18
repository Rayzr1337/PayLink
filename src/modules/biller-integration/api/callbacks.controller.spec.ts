import { Global, Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  BILLER_GATEWAY_PORT,
  Money,
  PAYMENT_RESULT_PORT,
  type BillerGatewayPort,
  type PaymentResultPort,
} from '../../../shared';
import { BILLER_CONFIG } from '../../../shared/config/biller.config';
import { BillerIntegrationModule } from '../biller-integration.module';

class RecordingPaymentResult implements PaymentResultPort {
  private readonly seen = new Set<string>();
  readonly calls: Array<{
    input: Parameters<PaymentResultPort['applyBillerResult']>[0];
    result: 'APPLIED' | 'IGNORED_DUPLICATE';
  }> = [];

  async applyBillerResult(
    input: Parameters<PaymentResultPort['applyBillerResult']>[0],
  ): Promise<'APPLIED' | 'IGNORED_DUPLICATE'> {
    const result = this.seen.has(input.reference)
      ? 'IGNORED_DUPLICATE'
      : 'APPLIED';
    this.seen.add(input.reference);
    this.calls.push({ input, result });
    return result;
  }
}

describe('TopUpNet CallbacksController (Hard case #6)', () => {
  let app: INestApplication<App>;
  let paymentResult: RecordingPaymentResult;
  let gateway: BillerGatewayPort;

  beforeEach(async () => {
    paymentResult = new RecordingPaymentResult();

    @Global()
    @Module({
      providers: [{ provide: PAYMENT_RESULT_PORT, useValue: paymentResult }],
      exports: [PAYMENT_RESULT_PORT],
    })
    class TestPaymentResultModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [TestPaymentResultModule, BillerIntegrationModule],
    })
      .overrideProvider(BILLER_CONFIG)
      .useValue({
        baseUrl: 'http://localhost:4000',
        callbackBaseUrl: 'http://localhost:3000',
        timeoutMs: 100,
        electroCoApiVersion: 'v1',
        electroCoV2Secret: 'secret',
      })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    gateway = moduleRef.get<BillerGatewayPort>(BILLER_GATEWAY_PORT);
  });

  afterEach(async () => {
    await app.close();
  });

  it('provides BILLER_GATEWAY_PORT from BillerIntegrationModule', () => {
    expect(gateway).toBeDefined();
    expect(Money.of('10.00').toString()).toBe('10.00');
  });

  it('maps success callback to CONFIRMED with source CALLBACK and returns 200 even on duplicates', async () => {
    await request(app.getHttpServer())
      .post('/callbacks/topupnet')
      .send({ reference: 'PL-20261218-00000020', status: 'success' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/callbacks/topupnet')
      .send({ reference: 'PL-20261218-00000020', status: 'success' })
      .expect(200);

    expect(paymentResult.calls).toEqual([
      {
        input: {
          reference: 'PL-20261218-00000020',
          outcome: 'CONFIRMED',
          source: 'CALLBACK',
        },
        result: 'APPLIED',
      },
      {
        input: {
          reference: 'PL-20261218-00000020',
          outcome: 'CONFIRMED',
          source: 'CALLBACK',
        },
        result: 'IGNORED_DUPLICATE',
      },
    ]);
  });

  it('maps failed callback to REFUSED with source CALLBACK and returns 200', async () => {
    await request(app.getHttpServer())
      .post('/callbacks/topupnet')
      .send({
        reference: 'PL-20261218-00000021',
        status: 'failed',
        reason: 'Subscriber unreachable',
      })
      .expect(200);

    expect(paymentResult.calls).toEqual([
      {
        input: {
          reference: 'PL-20261218-00000021',
          outcome: 'REFUSED',
          source: 'CALLBACK',
          reason: 'Subscriber unreachable',
        },
        result: 'APPLIED',
      },
    ]);
  });
});

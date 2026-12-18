import { Global, Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { App } from 'supertest/types';
import { createMockBillersApp } from '../../../mock-billers/src/app';
import {
  BILLER_GATEWAY_PORT,
  Money,
  PAYMENT_RESULT_PORT,
  type BillerGatewayPort,
  type PaymentResultPort,
} from '../../shared';
import { BILLER_CONFIG } from '../../shared/config/biller.config';
import { BillerIntegrationModule } from './biller-integration.module';

class IntegrationPaymentResult implements PaymentResultPort {
  private readonly applied = new Set<string>();
  readonly events: Array<{ reference: string; status: string }> = [];

  async applyBillerResult(input: {
    reference: string;
    outcome: 'CONFIRMED' | 'REFUSED';
    source: 'CALLBACK' | 'RETRY' | 'SETTLEMENT';
    reason?: string;
  }): Promise<'APPLIED' | 'IGNORED_DUPLICATE'> {
    if (this.applied.has(input.reference)) {
      this.events.push({
        reference: input.reference,
        status: 'IGNORED_DUPLICATE',
      });
      return 'IGNORED_DUPLICATE';
    }
    this.applied.add(input.reference);
    this.events.push({ reference: input.reference, status: 'APPLIED' });
    return 'APPLIED';
  }
}

describe('BillerIntegrationModule + MockBillers Integration', () => {
  let mockServer: http.Server;
  let mockBaseUrl: string;
  let app: INestApplication<App>;
  let appBaseUrl: string;
  let gateway: BillerGatewayPort;
  let paymentResult: IntegrationPaymentResult;

  beforeAll(async () => {
    const { app: mockExpress } = createMockBillersApp({
      aquaCoDefaultDelayMs: 10,
      callbackDelayMs: 20,
    });
    mockServer = await new Promise<http.Server>((resolve) => {
      const s = mockExpress.listen(0, '127.0.0.1', () => resolve(s));
    });
    const mockAddr = mockServer.address() as AddressInfo;
    mockBaseUrl = `http://127.0.0.1:${mockAddr.port}`;

    paymentResult = new IntegrationPaymentResult();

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
      .useFactory({
        factory: () => ({
          baseUrl: mockBaseUrl,
          get callbackBaseUrl(): string {
            return appBaseUrl;
          },
          timeoutMs: 120,
          electroCoApiVersion: 'v1' as const,
          electroCoV2Secret: 'secret',
        }),
      })
      .compile();

    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1');
    const appAddr = app.getHttpServer().address() as AddressInfo;
    appBaseUrl = `http://127.0.0.1:${appAddr.port}`;
    gateway = moduleRef.get<BillerGatewayPort>(BILLER_GATEWAY_PORT);
  });

  afterAll(async () => {
    await app.close();
    mockServer.closeAllConnections?.();
    await new Promise<void>((resolve, reject) =>
      mockServer.close((err) => (err ? reject(err) : resolve())),
    );
  });

  beforeEach(async () => {
    for (const biller of ['electroco', 'aquaco', 'topupnet']) {
      await fetch(`${mockBaseUrl}/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          biller,
          mode: 'ok',
          delayMs: biller === 'aquaco' ? 10 : 0,
        }),
      });
    }
  });

  it('Hard case #2: returns TIMEOUT when ElectroCo is injected with 12s delay while AquaCo still succeeds', async () => {
    await fetch(`${mockBaseUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        biller: 'electroco',
        mode: 'slow',
        delayMs: 12000,
      }),
    });

    const [electroRes, aquaRes] = await Promise.all([
      gateway.pay({
        billerCode: 'ELECTROCO',
        reference: 'PL-INT-TIMEOUT-1',
        fields: { meterNumber: 'M-1' },
        amount: Money.of('50.00'),
      }),
      gateway.pay({
        billerCode: 'AQUACO',
        reference: 'PL-INT-AQUA-OK-1',
        fields: { AccountNo: 'ACC-1' },
        amount: Money.of('50.00'),
      }),
    ]);

    expect(electroRes.outcome).toBe('TIMEOUT');
    expect(aquaRes.outcome).toBe('CONFIRMED');
  });

  it('Hard case #3: maps AquaCo E101 overpayment and E500 failure injection to REFUSED', async () => {
    const overpay = await gateway.pay({
      billerCode: 'AQUACO',
      reference: 'PL-INT-AQUA-OVER-1',
      fields: { AccountNo: 'ACC-1' },
      amount: Money.of('250.00'),
    });
    expect(overpay.outcome).toBe('REFUSED');
    expect(overpay.reason).toContain('E101');

    await fetch(`${mockBaseUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ biller: 'aquaco', mode: 'refuse', delayMs: 5 }),
    });
    const internalErr = await gateway.pay({
      billerCode: 'AQUACO',
      reference: 'PL-INT-AQUA-ERR-1',
      fields: { AccountNo: 'ACC-1' },
      amount: Money.of('50.00'),
    });
    expect(internalErr.outcome).toBe('REFUSED');
    expect(internalErr.reason).toContain('E500');
  });

  it('Hard case #6: handles duplicate TopUpNet callback from mock server and applies once', async () => {
    await fetch(`${mockBaseUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        biller: 'topupnet',
        mode: 'duplicate-callback',
      }),
    });

    const payRes = await gateway.pay({
      billerCode: 'TOPUPNET',
      reference: 'PL-INT-TOPUP-DUP-1',
      fields: { phoneNumber: '01000000001' },
      amount: Money.of('30.00'),
    });
    expect(payRes.outcome).toBe('ACCEPTED_ASYNC');

    const deadline = Date.now() + 1000;
    while (
      Date.now() < deadline &&
      paymentResult.events.filter((e) => e.reference === 'PL-INT-TOPUP-DUP-1')
        .length < 2
    ) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    const matching = paymentResult.events.filter(
      (e) => e.reference === 'PL-INT-TOPUP-DUP-1',
    );
    expect(matching).toEqual([
      { reference: 'PL-INT-TOPUP-DUP-1', status: 'APPLIED' },
      { reference: 'PL-INT-TOPUP-DUP-1', status: 'IGNORED_DUPLICATE' },
    ]);
  });
});

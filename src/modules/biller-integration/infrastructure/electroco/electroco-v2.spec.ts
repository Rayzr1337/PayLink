import { createHmac } from 'node:crypto';
import type * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createMockBillersApp } from '../../../../../mock-billers/src/app';
import { Money } from '../../../../shared';
import { FetchBillerHttpClient } from '../fetch-biller-http-client';
import { ElectroCoAdapter } from './electroco.adapter';
import {
  egpToPiasters,
  ElectroCoV2Adapter,
  piastersToMoney,
} from './electroco-v2.adapter';

describe('ElectroCoV2Adapter & ElectroCo v2 mock', () => {
  const secret = 'test-electroco-v2-secret';
  let mockServer: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const { app } = createMockBillersApp({
      aquaCoDefaultDelayMs: 10,
      callbackDelayMs: 10,
      electroCoV2Secret: secret,
    });
    mockServer = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = mockServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    mockServer.closeAllConnections?.();
    await new Promise<void>((resolve, reject) =>
      mockServer.close((err) => (err ? reject(err) : resolve())),
    );
  });

  it('converts EGP Money to integer piasters and back without floats', () => {
    expect(egpToPiasters(Money.of('123.45'))).toBe(12345);
    expect(egpToPiasters(Money.of('0.05'))).toBe(5);
    expect(egpToPiasters(Money.of('0.00'))).toBe(0);
    expect(egpToPiasters(Money.of('-1.25'))).toBe(-125);
    expect(piastersToMoney(12345).toString()).toBe('123.45');
    expect(piastersToMoney(5).toString()).toBe('0.05');
    expect(piastersToMoney(-125).toString()).toBe('-1.25');
    expect(() => piastersToMoney(12.5)).toThrow(/integer/);
  });

  it('signs v2 requests with HMAC-SHA256 and handles inquiry, pay, and queryStatus', async () => {
    const adapter = new ElectroCoV2Adapter(
      new FetchBillerHttpClient(1000),
      baseUrl,
      secret,
    );

    const inquiry = await adapter.inquiry({ fields: { meterNumber: 'M-202' } });
    expect(inquiry.amountDue).toBeInstanceOf(Money);
    expect(inquiry.amountDue.toString()).toBe('123.45');

    const pay = await adapter.pay({
      reference: 'PL-V2-0001',
      fields: { meterNumber: 'M-202' },
      amount: Money.of('123.45'),
    });
    expect(pay).toEqual({
      outcome: 'CONFIRMED',
      billerReference: expect.stringMatching(/^EC2-/),
    });

    const status = await adapter.queryStatus({ reference: 'PL-V2-0001' });
    expect(status).toEqual({ outcome: 'CONFIRMED' });
  });

  it('rejects unsigned or wrongly signed v2 requests with 401 on the mock', async () => {
    const rawBody = JSON.stringify({ meter_no: 'M-202' });

    const unsigned = await fetch(`${baseUrl}/electroco/v2/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: rawBody,
    });
    expect(unsigned.status).toBe(401);

    const wrongSig = createHmac('sha256', 'wrong-secret')
      .update(rawBody)
      .digest('hex');
    const badSigned = await fetch(`${baseUrl}/electroco/v2/inquiry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Signature': wrongSig,
      },
      body: rawBody,
    });
    expect(badSigned.status).toBe(401);
  });

  it('maps refusal mode and missing payment status over v2', async () => {
    const adapter = new ElectroCoV2Adapter(
      new FetchBillerHttpClient(1000),
      baseUrl,
      secret,
    );

    await fetch(`${baseUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ biller: 'electroco', mode: 'refuse' }),
    });
    try {
      const refused = await adapter.pay({
        reference: 'PL-V2-REFUSED-1',
        fields: { meterNumber: 'M-202' },
        amount: Money.of('60.00'),
      });
      expect(refused.outcome).toBe('REFUSED');
      expect(refused.reason).toContain('refused');

      const status = await adapter.queryStatus({
        reference: 'PL-V2-NEVER-SENT',
      });
      expect(status).toEqual({ outcome: 'NOT_FOUND' });
    } finally {
      await fetch(`${baseUrl}/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ biller: 'electroco', mode: 'ok' }),
      });
    }
  });

  it('switches ElectroCoAdapter to v2 when configured with ELECTROCO_API_VERSION=v2', async () => {
    const adapter = new ElectroCoAdapter(
      new FetchBillerHttpClient(1000),
      baseUrl,
      { version: 'v2', secret },
    );

    const pay = await adapter.pay({
      reference: 'PL-V2-SWITCH-1',
      fields: { meterNumber: 'M-300' },
      amount: Money.of('50.00'),
    });
    expect(pay.outcome).toBe('CONFIRMED');
    expect(pay.billerReference).toMatch(/^EC2-/);
  });
});

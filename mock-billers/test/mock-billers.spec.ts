import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createMockBillersApp } from '../src/app';

describe('mock-billers server', () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const { app } = createMockBillersApp({
      aquaCoDefaultDelayMs: 10,
      callbackDelayMs: 20,
    });
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Unexpected server address');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('responds ok on /health', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });

  it('handles ElectroCo v1 inquiry, pay, status query, and refuse/down controls', async () => {
    const inq = await fetch(`${baseUrl}/electroco/v1/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meterNumber: 'M-100' }),
    });
    assert.equal(inq.status, 200);
    const inqJson = (await inq.json()) as {
      meterNumber: string;
      amountDue: string;
    };
    assert.equal(inqJson.meterNumber, 'M-100');
    assert.equal(inqJson.amountDue, '123.45');

    const pay = await fetch(`${baseUrl}/electroco/v1/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference: 'PL-20261218-00000001',
        meterNumber: 'M-100',
        amount: '123.45',
      }),
    });
    assert.equal(pay.status, 200);
    const payJson = (await pay.json()) as { status: string; receiptId: string };
    assert.equal(payJson.status, 'PAID');
    assert.ok(payJson.receiptId);

    const status = await fetch(
      `${baseUrl}/electroco/v1/payments/PL-20261218-00000001`,
    );
    assert.deepEqual(await status.json(), { status: 'PAID' });

    const missing = await fetch(
      `${baseUrl}/electroco/v1/payments/PL-UNKNOWN`,
    );
    assert.deepEqual(await missing.json(), { status: 'NOT_FOUND' });

    await fetch(`${baseUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ biller: 'electroco', mode: 'refuse' }),
    });
    const refused = await fetch(`${baseUrl}/electroco/v1/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference: 'PL-20261218-00000002',
        meterNumber: 'M-100',
        amount: '50.00',
      }),
    });
    assert.equal(((await refused.json()) as { status: string }).status, 'REFUSED');

    await fetch(`${baseUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ biller: 'electroco', mode: 'down' }),
    });
    const downRes = await fetch(`${baseUrl}/electroco/v1/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meterNumber: 'M-100' }),
    });
    assert.equal(downRes.status, 503);

    await fetch(`${baseUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ biller: 'electroco', mode: 'ok' }),
    });
  });

  it('handles AquaCo SOAP XML inquiry, pay, E101 overpayment refusal, and E500 mode', async () => {
    const inq = await fetch(`${baseUrl}/aquaco/soap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/xml' },
      body: '<InquiryRequest><AccountNo>ACC-1</AccountNo></InquiryRequest>',
    });
    assert.equal(inq.status, 200);
    assert.match(await inq.text(), /<AmountDue>150\.00<\/AmountDue>/);

    const okPay = await fetch(`${baseUrl}/aquaco/soap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/xml' },
      body: '<PayRequest><Ref>PL-AQ-1</Ref><AccountNo>ACC-1</AccountNo><Amount>100.00</Amount></PayRequest>',
    });
    assert.match(await okPay.text(), /<Code>00<\/Code>/);

    const overPay = await fetch(`${baseUrl}/aquaco/soap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/xml' },
      body: '<PayRequest><Ref>PL-AQ-2</Ref><AccountNo>ACC-1</AccountNo><Amount>200.00</Amount></PayRequest>',
    });
    assert.match(await overPay.text(), /<Code>E101<\/Code>/);

    await fetch(`${baseUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ biller: 'aquaco', mode: 'refuse', delayMs: 5 }),
    });
    const errPay = await fetch(`${baseUrl}/aquaco/soap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/xml' },
      body: '<PayRequest><Ref>PL-AQ-3</Ref><AccountNo>ACC-1</AccountNo><Amount>50.00</Amount></PayRequest>',
    });
    assert.match(await errPay.text(), /<Code>E500<\/Code>/);

    await fetch(`${baseUrl}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ biller: 'aquaco', mode: 'ok', delayMs: 5 }),
    });
  });

  it('handles TopUpNet async 202 + duplicate-callback mode and settlement CSV', async () => {
    const received: Array<{ reference: string; status: string }> = [];
    const callbackServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) {
        chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
      }
      received.push(
        JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          reference: string;
          status: string;
        },
      );
      res.writeHead(200);
      res.end('ok');
    });
    await new Promise<void>((resolve) =>
      callbackServer.listen(0, '127.0.0.1', () => resolve()),
    );
    const addr = callbackServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Unexpected callback server address');
    }

    try {
      await fetch(`${baseUrl}/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          biller: 'topupnet',
          mode: 'duplicate-callback',
        }),
      });

      const topup = await fetch(`${baseUrl}/topupnet/topup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference: 'PL-TOP-1',
          phoneNumber: '01000000000',
          amount: '50.00',
          callbackUrl: `http://127.0.0.1:${addr.port}/callbacks/topupnet`,
        }),
      });
      assert.equal(topup.status, 202);
      assert.deepEqual(await topup.json(), { status: 'accepted' });

      await new Promise((resolve) => setTimeout(resolve, 120));
      assert.equal(received.length, 2);
      assert.deepEqual(received[0], {
        reference: 'PL-TOP-1',
        status: 'success',
      });
      assert.deepEqual(received[1], {
        reference: 'PL-TOP-1',
        status: 'success',
      });

      const today = new Date().toISOString().slice(0, 10);
      const csvRes = await fetch(
        `${baseUrl}/electroco/settlement?date=${today}`,
      );
      assert.equal(csvRes.status, 200);
      const csv = await csvRes.text();
      assert.match(csv, /^reference,billerCode,amount,status,paidAt/m);
      assert.match(csv, /PL-20261218-00000001,ELECTROCO,123\.45,PAID,/);
    } finally {
      await fetch(`${baseUrl}/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ biller: 'topupnet', mode: 'ok' }),
      });
      await new Promise<void>((resolve, reject) =>
        callbackServer.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });
});

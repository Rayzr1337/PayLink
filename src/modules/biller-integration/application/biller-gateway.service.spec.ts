import { createHmac } from 'node:crypto';
import * as http from 'node:http';
import { Money, NotFoundError } from '../../../shared';
import type { BillerConfig } from '../../../shared/config/biller.config';
import { BillerGatewayService } from './biller-gateway.service';

describe('BillerGatewayService', () => {
  let mockServer: http.Server;
  let baseUrl: string;
  let electroCoMode: 'ok' | 'refuse' | 'slow' | 'down' = 'ok';
  let electroCoDelayMs = 0;
  let aquaCoResponseXml =
    '<PayResponse><Code>00</Code><ReceiptId>AQ-1</ReceiptId></PayResponse>';
  let lastTopUpNetBody: Record<string, unknown> | null = null;

  beforeAll(async () => {
    mockServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const url = req.url ?? '/';

      if (url === '/electroco/v2/inquiry') {
        const expected = createHmac('sha256', 'secret')
          .update(rawBody)
          .digest('hex');
        if (req.headers['x-signature'] !== expected) {
          res.writeHead(401).end('invalid signature');
          return;
        }
        const body = JSON.parse(rawBody) as { meter_no: string };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            meter_no: body.meter_no,
            amount_due_piasters: 9999,
            customer_name: 'Test V2 Customer',
          }),
        );
        return;
      }

      if (url === '/electroco/v1/inquiry') {
        if (electroCoMode === 'down') {
          res.writeHead(503).end('down');
          return;
        }
        const body = JSON.parse(rawBody) as { meterNumber: string };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            meterNumber: body.meterNumber,
            amountDue: '123.45',
            customerName: 'Test Customer',
          }),
        );
        return;
      }

      if (url === '/electroco/v1/pay') {
        if (electroCoMode === 'slow' && electroCoDelayMs > 0) {
          await new Promise((r) => setTimeout(r, electroCoDelayMs));
        }
        if (electroCoMode === 'refuse') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              status: 'REFUSED',
              receiptId: null,
              reason: 'Insufficient meter credit limit',
            }),
          );
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'PAID', receiptId: 'EC-99' }));
        return;
      }

      if (url === '/electroco/v1/payments/PL-20261218-00000001') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'PAID' }));
        return;
      }

      if (url === '/electroco/v1/payments/PL-SLOW-STATUS') {
        await new Promise((r) => setTimeout(r, 250));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'PAID' }));
        return;
      }

      if (url === '/aquaco/soap') {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        if (rawBody.includes('<InquiryRequest>')) {
          res.end('<InquiryResponse><AmountDue>150.00</AmountDue></InquiryResponse>');
          return;
        }
        res.end(aquaCoResponseXml);
        return;
      }

      if (url === '/topupnet/topup') {
        lastTopUpNetBody = JSON.parse(rawBody) as Record<string, unknown>;
        res.writeHead(202, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'accepted' }));
        return;
      }

      res.writeHead(404).end();
    });

    await new Promise<void>((resolve) =>
      mockServer.listen(0, '127.0.0.1', () => resolve()),
    );
    const addr = mockServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Unexpected mock server address');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      mockServer.close((err) => (err ? reject(err) : resolve())),
    );
  });

  beforeEach(() => {
    electroCoMode = 'ok';
    electroCoDelayMs = 0;
    aquaCoResponseXml =
      '<PayResponse><Code>00</Code><ReceiptId>AQ-1</ReceiptId></PayResponse>';
    lastTopUpNetBody = null;
  });

  function createService(
    timeoutMs = 500,
    configOverrides: Partial<BillerConfig> = {},
  ): BillerGatewayService {
    return BillerGatewayService.fromConfig({
      baseUrl,
      callbackBaseUrl: 'http://localhost:3000',
      timeoutMs,
      electroCoApiVersion: 'v1',
      electroCoV2Secret: 'secret',
      ...configOverrides,
    });
  }

  it('performs ElectroCo inquiry, confirmed pay, refused pay, and status query', async () => {
    const service = createService();

    const inquiry = await service.inquiry({
      billerCode: 'ELECTROCO',
      fields: { meterNumber: 'M-101' },
    });
    expect(inquiry.amountDue).toBeInstanceOf(Money);
    expect(inquiry.amountDue.toString()).toBe('123.45');

    const paid = await service.pay({
      billerCode: 'ELECTROCO',
      reference: 'PL-20261218-00000001',
      fields: { meterNumber: 'M-101' },
      amount: Money.of('123.45'),
    });
    expect(paid).toEqual({
      outcome: 'CONFIRMED',
      billerReference: 'EC-99',
    });

    electroCoMode = 'refuse';
    const refused = await service.pay({
      billerCode: 'ELECTROCO',
      reference: 'PL-20261218-00000002',
      fields: { meterNumber: 'M-101' },
      amount: Money.of('50.00'),
    });
    expect(refused).toEqual({
      outcome: 'REFUSED',
      reason: 'Insufficient meter credit limit',
    });

    const status = await service.queryStatus({
      billerCode: 'ELECTROCO',
      reference: 'PL-20261218-00000001',
    });
    expect(status).toEqual({ outcome: 'CONFIRMED' });
  });

  it('honors the injected ElectroCo v2 config even when env defaults to v1', async () => {
    const originalVersion = process.env.ELECTROCO_API_VERSION;
    process.env.ELECTROCO_API_VERSION = 'v1';
    try {
      const service = createService(500, { electroCoApiVersion: 'v2' });
      const inquiry = await service.inquiry({
        billerCode: 'ELECTROCO',
        fields: { meterNumber: 'M-202' },
      });
      expect(inquiry.amountDue.toString()).toBe('99.99');
    } finally {
      if (originalVersion === undefined) {
        delete process.env.ELECTROCO_API_VERSION;
      } else {
        process.env.ELECTROCO_API_VERSION = originalVersion;
      }
    }
  });

  it('Hard case #3: builds AquaCo SOAP XML and maps E101 and E500 error codes to REFUSED with clear reasons', async () => {
    const service = createService();

    const inquiry = await service.inquiry({
      billerCode: 'AquaCo',
      fields: { AccountNo: 'ACC-55' },
    });
    expect(inquiry.amountDue.toString()).toBe('150.00');

    aquaCoResponseXml =
      '<PayResponse><Code>E101</Code><Message>Payment amount exceeds bill</Message></PayResponse>';
    const overpayment = await service.pay({
      billerCode: 'AQUACO',
      reference: 'PL-20261218-00000003',
      fields: { AccountNo: 'ACC-55' },
      amount: Money.of('200.00'),
    });
    expect(overpayment.outcome).toBe('REFUSED');
    expect(overpayment.reason).toContain('E101');
    expect(overpayment.reason?.toLowerCase()).toContain('exceeds');

    aquaCoResponseXml = '<PayResponse><Code>E500</Code></PayResponse>';
    const internalErr = await service.pay({
      billerCode: 'AQUACO',
      reference: 'PL-20261218-00000004',
      fields: { AccountNo: 'ACC-55' },
      amount: Money.of('50.00'),
    });
    expect(internalErr.outcome).toBe('REFUSED');
    expect(internalErr.reason).toContain('E500');
  });

  it('submits TopUpNet async topup and returns ACCEPTED_ASYNC with callbackUrl', async () => {
    const service = createService();

    const result = await service.pay({
      billerCode: 'TopUpNet',
      reference: 'PL-20261218-00000005',
      fields: { phoneNumber: '01001234567' },
      amount: Money.of('50.00'),
    });

    expect(result).toEqual({ outcome: 'ACCEPTED_ASYNC' });
    expect(lastTopUpNetBody).toEqual({
      reference: 'PL-20261218-00000005',
      phoneNumber: '01001234567',
      amount: '50.00',
      callbackUrl: 'http://localhost:3000/callbacks/topupnet',
    });
  });

  it('Hard case #2 & NFR-3: returns TIMEOUT via AbortController when biller exceeds timeout without affecting other billers', async () => {
    const service = createService(80);
    electroCoMode = 'slow';
    electroCoDelayMs = 250;

    const [electroOutcome, aquaOutcome] = await Promise.all([
      service.pay({
        billerCode: 'ELECTROCO',
        reference: 'PL-20261218-00000006',
        fields: { meterNumber: 'M-101' },
        amount: Money.of('25.00'),
      }),
      service.pay({
        billerCode: 'AQUACO',
        reference: 'PL-20261218-00000007',
        fields: { AccountNo: 'ACC-55' },
        amount: Money.of('25.00'),
      }),
    ]);

    expect(electroOutcome.outcome).toBe('TIMEOUT');
    expect(aquaOutcome.outcome).toBe('CONFIRMED');
  });

  it('returns PENDING instead of throwing when a status query times out', async () => {
    const service = createService(80);

    await expect(
      service.queryStatus({
        billerCode: 'ELECTROCO',
        reference: 'PL-SLOW-STATUS',
      }),
    ).resolves.toEqual({ outcome: 'PENDING' });
  });

  it('throws NotFoundError for an unknown biller code', async () => {
    const service = createService();

    await expect(
      service.inquiry({ billerCode: 'UNKNOWN_BILLER', fields: {} }),
    ).rejects.toThrow(NotFoundError);
  });
});

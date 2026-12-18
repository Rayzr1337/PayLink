import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { RequestWithRawBody } from '../app';
import { toPiasters, waitMs, type MockBillersState } from '../state';

function verifyHmacSignature(
  rawBody: Buffer | undefined,
  headerValue: string | undefined,
  secret: string,
): boolean {
  if (!headerValue) {
    return false;
  }
  const expected = createHmac('sha256', secret)
    .update(rawBody ?? Buffer.alloc(0))
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(headerValue.trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

function piastersToEgpString(piasters: number): string {
  const sign = piasters < 0 ? '-' : '';
  const abs = Math.abs(piasters);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

export function createElectroCoRouter(state: MockBillersState): Router {
  const router = Router();

  router.use('/electroco/v1', async (_req: Request, res: Response, next) => {
    const ctrl = state.getControl('electroco');
    if (ctrl.mode === 'down') {
      res.status(503).json({ error: 'ElectroCo unavailable' });
      return;
    }
    await waitMs(ctrl.delayMs);
    next();
  });

  router.post('/electroco/v1/inquiry', (req: Request, res: Response) => {
    const { meterNumber } = (req.body ?? {}) as { meterNumber?: unknown };
    if (typeof meterNumber !== 'string' || meterNumber.trim().length === 0) {
      res.status(400).json({ error: 'meterNumber is required' });
      return;
    }

    res.status(200).json({
      meterNumber,
      amountDue: state.defaultElectroCoDue,
      customerName: `Customer ${meterNumber}`,
    });
  });

  router.post('/electroco/v1/pay', (req: Request, res: Response) => {
    const { reference, meterNumber, amount } = (req.body ?? {}) as {
      reference?: unknown;
      meterNumber?: unknown;
      amount?: unknown;
    };

    if (
      typeof reference !== 'string' ||
      typeof meterNumber !== 'string' ||
      (typeof amount !== 'string' && typeof amount !== 'number')
    ) {
      res.status(400).json({
        error: 'reference, meterNumber, and amount are required',
      });
      return;
    }

    const ctrl = state.getControl('electroco');
    const amountStr = String(amount);

    if (ctrl.mode === 'refuse') {
      state.recordPayment('electroco', reference, amountStr, 'REFUSED');
      res.status(200).json({
        status: 'REFUSED',
        receiptId: null,
        reason: 'Payment refused by ElectroCo',
      });
      return;
    }

    const receiptId = state.nextReceiptId('EC');
    state.recordPayment('electroco', reference, amountStr, 'PAID');
    res.status(200).json({
      status: 'PAID',
      receiptId,
    });
  });

  router.get(
    '/electroco/v1/payments/:reference',
    (req: Request, res: Response) => {
      const reference = String(req.params.reference ?? '');
      const found = state.payments.electroco.get(reference);
      res.status(200).json({
        status: found ? found.status : 'NOT_FOUND',
      });
    },
  );

  router.use('/electroco/v2', async (req: Request, res: Response, next) => {
    const rawBody = (req as RequestWithRawBody).rawBody;
    const signature = req.header('x-signature');
    if (!verifyHmacSignature(rawBody, signature, state.electroCoV2Secret)) {
      res.status(401).json({ error: 'Invalid or missing X-Signature' });
      return;
    }

    const ctrl = state.getControl('electroco');
    if (ctrl.mode === 'down') {
      res.status(503).json({ error: 'ElectroCo unavailable' });
      return;
    }
    await waitMs(ctrl.delayMs);
    next();
  });

  router.post('/electroco/v2/inquiry', (req: Request, res: Response) => {
    const { meter_no } = (req.body ?? {}) as { meter_no?: unknown };
    if (typeof meter_no !== 'string' || meter_no.trim().length === 0) {
      res.status(400).json({ error: 'meter_no is required' });
      return;
    }

    res.status(200).json({
      meter_no,
      amount_due_piasters: toPiasters(state.defaultElectroCoDue),
      customer_name: `Customer ${meter_no}`,
    });
  });

  router.post('/electroco/v2/pay', (req: Request, res: Response) => {
    const { payment_ref, meter_no, amount_piasters } = (req.body ?? {}) as {
      payment_ref?: unknown;
      meter_no?: unknown;
      amount_piasters?: unknown;
    };

    if (
      typeof payment_ref !== 'string' ||
      typeof meter_no !== 'string' ||
      typeof amount_piasters !== 'number' ||
      !Number.isInteger(amount_piasters)
    ) {
      res.status(400).json({
        error: 'payment_ref, meter_no, and integer amount_piasters are required',
      });
      return;
    }

    const ctrl = state.getControl('electroco');
    const amountEgp = piastersToEgpString(amount_piasters);

    if (ctrl.mode === 'refuse') {
      state.recordPayment('electroco', payment_ref, amountEgp, 'REFUSED');
      res.status(200).json({
        status: 'REFUSED',
        receipt_id: null,
        reason: 'Payment refused by ElectroCo v2',
      });
      return;
    }

    const receiptId = state.nextReceiptId('EC2');
    state.recordPayment('electroco', payment_ref, amountEgp, 'PAID');
    res.status(200).json({
      status: 'PAID',
      receipt_id: receiptId,
    });
  });

  router.get(
    '/electroco/v2/payments/:reference',
    (req: Request, res: Response) => {
      const reference = String(req.params.reference ?? '');
      const found = state.payments.electroco.get(reference);
      res.status(200).json({
        status: found ? found.status : 'NOT_FOUND',
      });
    },
  );

  return router;
}

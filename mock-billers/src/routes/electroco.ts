import { Router, type Request, type Response } from 'express';
import { waitMs, type MockBillersState } from '../state';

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

  return router;
}

import { Router, type Request, type Response } from 'express';
import { waitMs, type MockBillersState } from '../state';

async function postCallback(
  callbackUrl: string,
  payload: { reference: string; status: 'success' | 'failed' },
): Promise<void> {
  try {
    await fetch(callbackUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Ignore callback delivery errors in mock background dispatch
  }
}

export function createTopUpNetRouter(state: MockBillersState): Router {
  const router = Router();

  router.use('/topupnet', async (_req: Request, res: Response, next) => {
    const ctrl = state.getControl('topupnet');
    if (ctrl.mode === 'down') {
      res.status(503).json({ error: 'TopUpNet unavailable' });
      return;
    }
    if (ctrl.mode === 'slow' && ctrl.delayMs > 0) {
      await waitMs(ctrl.delayMs);
    }
    next();
  });

  router.post('/topupnet/topup', (req: Request, res: Response) => {
    const { reference, phoneNumber, amount, callbackUrl } = (req.body ??
      {}) as {
      reference?: unknown;
      phoneNumber?: unknown;
      amount?: unknown;
      callbackUrl?: unknown;
    };

    if (
      typeof reference !== 'string' ||
      typeof phoneNumber !== 'string' ||
      (typeof amount !== 'string' && typeof amount !== 'number') ||
      typeof callbackUrl !== 'string'
    ) {
      res.status(400).json({
        error: 'reference, phoneNumber, amount, and callbackUrl are required',
      });
      return;
    }

    const ctrl = state.getControl('topupnet');
    const outcomeStatus: 'success' | 'failed' =
      ctrl.mode === 'refuse' ? 'failed' : 'success';
    const settledStatus = outcomeStatus === 'success' ? 'PAID' : 'REFUSED';
    const amountStr = String(amount);

    state.recordPayment('topupnet', reference, amountStr, 'PENDING');

    const delay =
      ctrl.delayMs > 0 && ctrl.mode !== 'slow'
        ? ctrl.delayMs
        : state.callbackDelayMs;

    const timer = setTimeout(() => {
      state.recordPayment('topupnet', reference, amountStr, settledStatus);
      void postCallback(callbackUrl, { reference, status: outcomeStatus });
      if (ctrl.mode === 'duplicate-callback') {
        const dupTimer = setTimeout(() => {
          void postCallback(callbackUrl, { reference, status: outcomeStatus });
        }, 25);
        dupTimer.unref();
      }
    }, delay);
    timer.unref();

    res.status(202).json({ status: 'accepted' });
  });

  router.get(
    '/topupnet/payments/:reference',
    (req: Request, res: Response) => {
      const reference = String(req.params.reference ?? '');
      const found = state.payments.topupnet.get(reference);
      res.status(200).json({
        status: found ? found.status : 'NOT_FOUND',
      });
    },
  );

  return router;
}

import { Router, type Request, type Response } from 'express';
import {
  BILLER_CODES,
  VALID_BILLERS,
  VALID_MODES,
  type BillerKey,
  type ControlMode,
  type MockBillersState,
} from '../state';

export function createControlRouter(state: MockBillersState): Router {
  const router = Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  router.get('/control', (_req: Request, res: Response) => {
    const result: Record<string, { mode: ControlMode; delayMs: number }> = {};
    for (const [key, value] of state.controls.entries()) {
      result[key] = { ...value };
    }
    res.status(200).json(result);
  });

  router.post('/control', (req: Request, res: Response) => {
    const { biller, mode, delayMs } = (req.body ?? {}) as {
      biller?: unknown;
      mode?: unknown;
      delayMs?: unknown;
    };

    const billerKey = String(biller ?? '')
      .trim()
      .toLowerCase() as BillerKey;
    const controlMode = String(mode ?? '')
      .trim()
      .toLowerCase() as ControlMode;

    if (!VALID_BILLERS.has(billerKey)) {
      res.status(400).json({ error: `Unknown biller: ${String(biller)}` });
      return;
    }
    if (!VALID_MODES.has(controlMode)) {
      res.status(400).json({ error: `Unknown mode: ${String(mode)}` });
      return;
    }

    const updated = state.setControl(
      billerKey,
      controlMode,
      typeof delayMs === 'number' ? delayMs : undefined,
    );
    res.status(200).json({ biller: billerKey, ...updated });
  });

  router.get('/:biller/settlement', (req: Request, res: Response) => {
    const billerKey = String(req.params.biller ?? '')
      .trim()
      .toLowerCase() as BillerKey;
    if (!VALID_BILLERS.has(billerKey)) {
      res.status(404).json({ error: `Unknown biller: ${billerKey}` });
      return;
    }

    const dateFilter =
      typeof req.query.date === 'string' ? req.query.date.trim() : null;
    const billerCode = BILLER_CODES[billerKey];

    const rows = state.settlementLog.filter((row) => {
      if (row.billerCode !== billerCode) {
        return false;
      }
      if (dateFilter && !row.paidAt.startsWith(dateFilter)) {
        return false;
      }
      return true;
    });

    const lines = ['reference,billerCode,amount,status,paidAt'];
    for (const row of rows) {
      lines.push(
        `${row.reference},${row.billerCode},${row.amount},${row.status},${row.paidAt}`,
      );
    }

    res.status(200).type('text/csv; charset=utf-8').send(`${lines.join('\n')}\n`);
  });

  return router;
}

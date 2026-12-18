import { setTimeout as sleep } from 'node:timers/promises';

export type BillerKey = 'electroco' | 'aquaco' | 'topupnet';
export type ControlMode =
  | 'ok'
  | 'slow'
  | 'refuse'
  | 'down'
  | 'duplicate-callback';

export interface BillerControl {
  mode: ControlMode;
  delayMs: number;
}

export interface MockPaymentRecord {
  reference: string;
  billerCode: string;
  amount: string;
  status: 'PAID' | 'REFUSED' | 'PENDING';
  paidAt: string;
}

export interface MockBillersOptions {
  aquaCoDefaultDelayMs?: number;
  callbackDelayMs?: number;
  defaultElectroCoDue?: string;
  defaultAquaCoDue?: string;
  electroCoV2Secret?: string;
}

export const VALID_BILLERS: ReadonlySet<BillerKey> = new Set([
  'electroco',
  'aquaco',
  'topupnet',
]);

export const VALID_MODES: ReadonlySet<ControlMode> = new Set([
  'ok',
  'slow',
  'refuse',
  'down',
  'duplicate-callback',
]);

export const BILLER_CODES: Record<BillerKey, string> = {
  electroco: 'ELECTROCO',
  aquaco: 'AQUACO',
  topupnet: 'TOPUPNET',
};

export function toPiasters(amountStr: string): number {
  const cleaned = amountStr.trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) {
    throw new Error(`Invalid decimal amount: ${amountStr}`);
  }
  const sign = match[1] === '-' ? -1 : 1;
  const whole = Number.parseInt(match[2], 10);
  const frac = Number.parseInt((match[3] ?? '').padEnd(2, '0'), 10);
  return sign * (whole * 100 + frac);
}

export async function waitMs(ms: number): Promise<void> {
  if (ms > 0) {
    // Do not keep the process alive for long injected delays after the client
    // has already timed out and disconnected.
    await sleep(ms, undefined, { ref: false });
  }
}

export class MockBillersState {
  readonly aquaCoDefaultDelayMs: number;
  readonly callbackDelayMs: number;
  readonly defaultElectroCoDue: string;
  readonly defaultAquaCoDue: string;
  readonly electroCoV2Secret: string;

  readonly controls: Map<BillerKey, BillerControl>;
  readonly payments: Record<BillerKey, Map<string, MockPaymentRecord>>;
  readonly settlementLog: MockPaymentRecord[] = [];
  private receiptSeq = 1;

  constructor(options: MockBillersOptions = {}) {
    this.aquaCoDefaultDelayMs = options.aquaCoDefaultDelayMs ?? 2000;
    this.callbackDelayMs = options.callbackDelayMs ?? 100;
    this.defaultElectroCoDue = options.defaultElectroCoDue ?? '123.45';
    this.defaultAquaCoDue = options.defaultAquaCoDue ?? '150.00';
    this.electroCoV2Secret =
      options.electroCoV2Secret ??
      process.env.ELECTROCO_V2_SECRET ??
      'dev-electroco-v2-secret';

    this.controls = new Map<BillerKey, BillerControl>([
      ['electroco', { mode: 'ok', delayMs: 0 }],
      ['aquaco', { mode: 'ok', delayMs: this.aquaCoDefaultDelayMs }],
      ['topupnet', { mode: 'ok', delayMs: 0 }],
    ]);

    this.payments = {
      electroco: new Map(),
      aquaco: new Map(),
      topupnet: new Map(),
    };
  }

  getControl(biller: BillerKey): BillerControl {
    return this.controls.get(biller) ?? { mode: 'ok', delayMs: 0 };
  }

  setControl(
    biller: BillerKey,
    mode: ControlMode,
    delayMs?: number,
  ): BillerControl {
    const defaultDelay = biller === 'aquaco' ? this.aquaCoDefaultDelayMs : 0;
    const resolvedDelay =
      typeof delayMs === 'number' && Number.isFinite(delayMs)
        ? Math.max(0, delayMs)
        : mode === 'slow'
          ? 12000
          : defaultDelay;
    const updated: BillerControl = { mode, delayMs: resolvedDelay };
    this.controls.set(biller, updated);
    return updated;
  }

  nextReceiptId(prefix: string): string {
    const id = `${prefix}-${this.receiptSeq}`;
    this.receiptSeq += 1;
    return id;
  }

  recordPayment(
    biller: BillerKey,
    reference: string,
    amount: string,
    status: 'PAID' | 'REFUSED' | 'PENDING',
  ): MockPaymentRecord {
    const record: MockPaymentRecord = {
      reference,
      billerCode: BILLER_CODES[biller],
      amount,
      status,
      paidAt: new Date().toISOString(),
    };
    this.payments[biller].set(reference, record);
    if (status === 'PAID' || status === 'REFUSED') {
      this.settlementLog.push(record);
    }
    return record;
  }
}

import { InvalidTransitionError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { Payment } from './payment';
import { PaymentState } from './payment-state';
import { PaymentStatus } from './payment-status';

const ALL_STATUSES = Object.values(PaymentStatus) as PaymentStatus[];

const LEGAL_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  [PaymentStatus.INITIATED]: [
    PaymentStatus.FUNDS_HELD,
    PaymentStatus.REJECTED,
  ],
  [PaymentStatus.FUNDS_HELD]: [PaymentStatus.SENT_TO_BILLER],
  [PaymentStatus.SENT_TO_BILLER]: [
    PaymentStatus.COMPLETED,
    PaymentStatus.FAILED,
    PaymentStatus.UNKNOWN,
  ],
  [PaymentStatus.COMPLETED]: [PaymentStatus.REFUNDED],
  [PaymentStatus.FAILED]: [PaymentStatus.REFUNDED],
  [PaymentStatus.UNKNOWN]: [PaymentStatus.COMPLETED, PaymentStatus.FAILED],
  [PaymentStatus.REJECTED]: [],
  [PaymentStatus.REFUNDED]: [],
};

function createPayment(status: PaymentStatus): Payment {
  return new Payment({
    id: 'payment-1',
    reference: 'PL-20261218-ABCDEF12',
    userId: 'user-1',
    serviceId: 'service-1',
    billerCode: 'ELECTROCO',
    channel: 'APP',
    idempotencyKey: 'key-1',
    requestHash: 'hash-1',
    billAmount: Money.of('100.00'),
    fee: Money.of('2.50'),
    customerInputs: { meterNumber: '12345' },
    status,
    createdAt: new Date('2026-12-18T10:00:00.000Z'),
  });
}

describe('Payment state transitions', () => {
  it('provides a state object for every status', () => {
    for (const status of ALL_STATUSES) {
      const state = PaymentState.forStatus(status);

      expect(state.status).toBe(status);
      expect(state.isFinal).toBe(
        status === PaymentStatus.REJECTED ||
          status === PaymentStatus.REFUNDED,
      );
    }
  });

  it('allows every legal transition and records history', () => {
    for (const from of ALL_STATUSES) {
      for (const to of LEGAL_TRANSITIONS[from]) {
        const payment = createPayment(from);

        payment.transitionTo(to, `move ${from} to ${to}`);

        expect(payment.status).toBe(to);
        expect(payment.previousStatus).toBe(from);
        expect(payment.history).toHaveLength(1);
        expect(payment.history[0].from).toBe(from);
        expect(payment.history[0].to).toBe(to);
        expect(payment.history[0].reason).toBe(`move ${from} to ${to}`);
        expect(payment.history[0].at).toBeInstanceOf(Date);
        expect(payment.pendingHistory).toHaveLength(1);
      }
    }
  });

  it('rejects every illegal transition without changing the payment', () => {
    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) {
        if (LEGAL_TRANSITIONS[from].includes(to)) {
          continue;
        }

        const payment = createPayment(from);

        expect(() => payment.transitionTo(to, 'illegal')).toThrow(
          InvalidTransitionError,
        );
        expect(payment.status).toBe(from);
        expect(payment.history).toHaveLength(0);
        expect(payment.pendingHistory).toHaveLength(0);
      }
    }
  });

  it('never refunds an UNKNOWN payment directly', () => {
    const payment = createPayment(PaymentStatus.UNKNOWN);

    expect(() =>
      payment.transitionTo(PaymentStatus.REFUNDED, 'unsafe refund'),
    ).toThrow(InvalidTransitionError);
    expect(payment.status).toBe(PaymentStatus.UNKNOWN);
  });

  it('requires a non-empty reason for every transition', () => {
    const payment = createPayment(PaymentStatus.INITIATED);

    expect(() =>
      payment.transitionTo(PaymentStatus.FUNDS_HELD, ''),
    ).toThrow();
    expect(() =>
      payment.transitionTo(PaymentStatus.FUNDS_HELD, '   '),
    ).toThrow();
    expect(payment.status).toBe(PaymentStatus.INITIATED);
    expect(payment.history).toHaveLength(0);
  });

  it('tracks previous status, pending history and persisted history', () => {
    const payment = createPayment(PaymentStatus.INITIATED);

    expect(payment.previousStatus).toBeNull();
    expect(payment.isFinal()).toBe(false);

    payment.transitionTo(PaymentStatus.FUNDS_HELD, 'funds held');
    payment.transitionTo(PaymentStatus.SENT_TO_BILLER, 'sent to biller');
    payment.transitionTo(PaymentStatus.UNKNOWN, 'biller timeout');
    payment.transitionTo(PaymentStatus.COMPLETED, 'confirmed by retry');

    expect(payment.previousStatus).toBe(PaymentStatus.UNKNOWN);
    expect(payment.isFinal()).toBe(false);
    expect(payment.history.map((entry) => entry.to)).toEqual([
      PaymentStatus.FUNDS_HELD,
      PaymentStatus.SENT_TO_BILLER,
      PaymentStatus.UNKNOWN,
      PaymentStatus.COMPLETED,
    ]);
    expect(payment.pendingHistory).toHaveLength(4);

    payment.markHistoryPersisted();

    expect(payment.history).toHaveLength(4);
    expect(payment.pendingHistory).toHaveLength(0);
  });

  it('calculates the total from bill amount and fee', () => {
    const payment = createPayment(PaymentStatus.INITIATED);

    expect(payment.total().toString()).toBe('102.50');
  });

  it('reports final states', () => {
    expect(createPayment(PaymentStatus.REJECTED).isFinal()).toBe(true);
    expect(createPayment(PaymentStatus.REFUNDED).isFinal()).toBe(true);
    expect(createPayment(PaymentStatus.COMPLETED).isFinal()).toBe(false);
  });
});

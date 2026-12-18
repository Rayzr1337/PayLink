import {
  paymentCompletedMessage,
  paymentFailedMessage,
  paymentRefundedMessage,
} from './message-templates';

describe('payment completed message', () => {
  it('communicates the successful payment with the reference', () => {
    expect(
      paymentCompletedMessage({ reference: 'PL-20261218-AB12' }),
    ).toBe('Your payment PL-20261218-AB12 has been completed successfully.');
  });
});

describe('payment failed message', () => {
  it('includes the failure reason', () => {
    expect(
      paymentFailedMessage({ reference: 'PL-20261218-AB12', reason: 'Biller refused the payment' }),
    ).toBe(
      'Your payment PL-20261218-AB12 failed (Biller refused the payment).',
    );
  });

  it('works without a reason', () => {
    expect(
      paymentFailedMessage({ reference: 'PL-20261218-AB12' }),
    ).toBe('Your payment PL-20261218-AB12 failed.');
  });
});

describe('payment refunded message', () => {
  it('communicates that the payment has been refunded', () => {
    expect(
      paymentRefundedMessage({ reference: 'PL-20261218-AB12' }),
    ).toBe('Your payment PL-20261218-AB12 has been refunded.');
  });
});

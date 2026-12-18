import {
  MAX_NOTIFICATION_ATTEMPTS,
  canRetry,
  nextAttemptCount,
} from './notification';

describe('notification attempts', () => {
  it('defines the maximum total attempts as three', () => {
    expect(MAX_NOTIFICATION_ATTEMPTS).toBe(3);
  });

  it('allows retry while below the maximum', () => {
    expect(canRetry(0)).toBe(true);
    expect(canRetry(1)).toBe(true);
    expect(canRetry(2)).toBe(true);
  });

  it('does not allow retry once the maximum is reached', () => {
    expect(canRetry(3)).toBe(false);
  });

  it('computes the next attempt count', () => {
    expect(nextAttemptCount(0)).toBe(1);
    expect(nextAttemptCount(2)).toBe(3);
  });
});

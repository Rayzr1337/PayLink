import { Money } from '../../../shared/money';
import {
  checkBlockedAccount,
  checkDailyLimit,
  checkSinglePayment,
  checkVelocity,
  evaluateFraud,
  type FraudConfig,
  type FraudContext,
} from './fraud-rules';

const DEFAULT_CONFIG: FraudConfig = {
  velocityWindowSeconds: 60,
  velocityMaxAttempts: 5,
  velocityBlockMinutes: 10,
};

function makeContext(overrides: Partial<FraudContext> = {}): FraudContext {
  return {
    userId: 'user-1',
    billAmount: Money.of('100.00'),
    fee: Money.of('2.50'),
    at: new Date('2026-12-18T12:00:00.000Z'),
    attemptsInWindow: 1,
    spentToday: Money.of('0.00'),
    verificationLevel: 'BASIC',
    blockedUntil: null,
    blockedBySupport: false,
    limits: {
      daily: Money.of('5000.00'),
      minSingle: Money.of('5.00'),
      maxSingle: Money.of('10000.00'),
    },
    ...overrides,
  };
}

describe('Fraud domain rules', () => {
  describe('BlockedAccountRule', () => {
    const blockedUntil = new Date('2026-12-18T12:10:00.000Z');

    it('rejects when blockedBySupport is true even without blockedUntil', () => {
      const result = checkBlockedAccount(
        makeContext({ blockedBySupport: true, blockedUntil: null }),
      );

      expect(result.passed).toBe(false);
      if (!result.passed) {
        expect(result.rule).toBe('BlockedAccountRule');
        expect(result.reason.length).toBeGreaterThan(0);
      }
    });

    it('rejects while at < blockedUntil (at +9m59s)', () => {
      const at = new Date('2026-12-18T12:09:59.000Z');
      const result = checkBlockedAccount(makeContext({ at, blockedUntil }));

      expect(result.passed).toBe(false);
      if (!result.passed) {
        expect(result.rule).toBe('BlockedAccountRule');
      }
    });

    it('allows at exact blockedUntil boundary (at +10m00s)', () => {
      const result = checkBlockedAccount(
        makeContext({ at: blockedUntil, blockedUntil }),
      );

      expect(result).toEqual({ passed: true });
    });

    it('allows when not blocked by support and blockedUntil is null or expired', () => {
      expect(checkBlockedAccount(makeContext())).toEqual({ passed: true });
      expect(
        checkBlockedAccount(
          makeContext({
            at: new Date('2026-12-18T12:10:01.000Z'),
            blockedUntil,
          }),
        ),
      ).toEqual({ passed: true });
    });
  });

  describe('VelocityRule', () => {
    const at = new Date('2026-12-18T12:00:00.000Z');

    it('allows 5 attempts in the rolling window', () => {
      const result = checkVelocity(
        makeContext({ at, attemptsInWindow: 5 }),
        DEFAULT_CONFIG,
      );

      expect(result).toEqual({ passed: true });
    });

    it('rejects the 6th attempt and requests blockUntil = at + 10 minutes', () => {
      const result = checkVelocity(
        makeContext({ at, attemptsInWindow: 6 }),
        DEFAULT_CONFIG,
      );

      expect(result.passed).toBe(false);
      if (!result.passed) {
        expect(result.rule).toBe('VelocityRule');
        expect(result.reason.length).toBeGreaterThan(0);
        expect(result.blockUntil).toEqual(
          new Date(at.getTime() + 10 * 60 * 1000),
        );
      }
    });

    it('uses thresholds from the passed FraudConfig rather than hardcoding', () => {
      const customConfig: FraudConfig = {
        velocityWindowSeconds: 30,
        velocityMaxAttempts: 3,
        velocityBlockMinutes: 15,
      };

      expect(
        checkVelocity(
          makeContext({ at, attemptsInWindow: 3 }),
          customConfig,
        ),
      ).toEqual({ passed: true });

      const tripped = checkVelocity(
        makeContext({ at, attemptsInWindow: 4 }),
        customConfig,
      );
      expect(tripped.passed).toBe(false);
      if (!tripped.passed) {
        expect(tripped.blockUntil).toEqual(
          new Date(at.getTime() + 15 * 60 * 1000),
        );
      }
    });
  });

  describe('DailyLimitRule', () => {
    it('allows BASIC user reaching exactly 5,000.00 (spentToday 4,000.00 + bill+fee 1,000.00)', () => {
      const result = checkDailyLimit(
        makeContext({
          verificationLevel: 'BASIC',
          spentToday: Money.of('4000.00'),
          billAmount: Money.of('997.50'),
          fee: Money.of('2.50'),
          limits: {
            daily: Money.of('5000.00'),
            minSingle: Money.of('5.00'),
            maxSingle: Money.of('10000.00'),
          },
        }),
      );

      expect(result).toEqual({ passed: true });
    });

    it('rejects BASIC user at 5,000.01 (one cent over daily limit)', () => {
      const result = checkDailyLimit(
        makeContext({
          verificationLevel: 'BASIC',
          spentToday: Money.of('4000.00'),
          billAmount: Money.of('997.51'),
          fee: Money.of('2.50'),
          limits: {
            daily: Money.of('5000.00'),
            minSingle: Money.of('5.00'),
            maxSingle: Money.of('10000.00'),
          },
        }),
      );

      expect(result.passed).toBe(false);
      if (!result.passed) {
        expect(result.rule).toBe('DailyLimitRule');
      }
    });

    it('allows VERIFIED user at exactly 30,000.00 and rejects 30,000.01', () => {
      const verifiedLimits = {
        daily: Money.of('30000.00'),
        minSingle: Money.of('5.00'),
        maxSingle: Money.of('10000.00'),
      };

      expect(
        checkDailyLimit(
          makeContext({
            verificationLevel: 'VERIFIED',
            spentToday: Money.of('25000.00'),
            billAmount: Money.of('4997.50'),
            fee: Money.of('2.50'),
            limits: verifiedLimits,
          }),
        ),
      ).toEqual({ passed: true });

      const over = checkDailyLimit(
        makeContext({
          verificationLevel: 'VERIFIED',
          spentToday: Money.of('25000.00'),
          billAmount: Money.of('4997.51'),
          fee: Money.of('2.50'),
          limits: verifiedLimits,
        }),
      );
      expect(over.passed).toBe(false);
      if (!over.passed) {
        expect(over.rule).toBe('DailyLimitRule');
      }
    });
  });

  describe('SinglePaymentRule', () => {
    it('passes minimum when billAmount is 5.00 and rejects 4.99', () => {
      expect(
        checkSinglePayment(
          makeContext({ billAmount: Money.of('5.00'), fee: Money.of('2.50') }),
        ),
      ).toEqual({ passed: true });

      const belowMin = checkSinglePayment(
        makeContext({ billAmount: Money.of('4.99'), fee: Money.of('2.50') }),
      );
      expect(belowMin.passed).toBe(false);
      if (!belowMin.passed) {
        expect(belowMin.rule).toBe('SinglePaymentRule');
      }
    });

    it('passes maximum when billAmount + fee is 10,000.00 and rejects 10,000.01', () => {
      expect(
        checkSinglePayment(
          makeContext({
            billAmount: Money.of('9997.50'),
            fee: Money.of('2.50'),
          }),
        ),
      ).toEqual({ passed: true });

      const aboveMax = checkSinglePayment(
        makeContext({
          billAmount: Money.of('9997.51'),
          fee: Money.of('2.50'),
        }),
      );
      expect(aboveMax.passed).toBe(false);
      if (!aboveMax.passed) {
        expect(aboveMax.rule).toBe('SinglePaymentRule');
      }
    });
  });

  describe('evaluateFraud chain order and stop-at-first-failure', () => {
    it('checks Blocked -> Velocity -> DailyLimit -> SinglePayment and stops at first failure', () => {
      const allFailing = makeContext({
        blockedBySupport: true,
        attemptsInWindow: 6,
        spentToday: Money.of('5000.00'),
        billAmount: Money.of('4.99'),
      });
      const first = evaluateFraud(allFailing, DEFAULT_CONFIG);
      expect(first.passed).toBe(false);
      if (!first.passed) {
        expect(first.rule).toBe('BlockedAccountRule');
        expect(first.blockUntil).toBeUndefined();
      }

      const velocityDailySingleFailing = makeContext({
        blockedBySupport: false,
        attemptsInWindow: 6,
        spentToday: Money.of('5000.00'),
        billAmount: Money.of('4.99'),
      });
      const second = evaluateFraud(velocityDailySingleFailing, DEFAULT_CONFIG);
      expect(second.passed).toBe(false);
      if (!second.passed) {
        expect(second.rule).toBe('VelocityRule');
      }

      const dailyAndSingleFailing = makeContext({
        attemptsInWindow: 1,
        spentToday: Money.of('5000.00'),
        billAmount: Money.of('4.99'),
      });
      const third = evaluateFraud(dailyAndSingleFailing, DEFAULT_CONFIG);
      expect(third.passed).toBe(false);
      if (!third.passed) {
        expect(third.rule).toBe('DailyLimitRule');
      }

      const onlySingleFailing = makeContext({
        attemptsInWindow: 1,
        spentToday: Money.of('0.00'),
        billAmount: Money.of('4.99'),
      });
      const fourth = evaluateFraud(onlySingleFailing, DEFAULT_CONFIG);
      expect(fourth.passed).toBe(false);
      if (!fourth.passed) {
        expect(fourth.rule).toBe('SinglePaymentRule');
      }

      expect(evaluateFraud(makeContext(), DEFAULT_CONFIG)).toEqual({
        passed: true,
      });
    });
  });
});

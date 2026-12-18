import { isWithinWindow } from './fee-calculator';

describe('isWithinWindow', () => {
  const startAtUtc = new Date('2026-12-18T00:00:00.000Z');
  const endAtUtc = new Date('2026-12-19T00:00:00.000Z');

  it('returns false before startAtUtc', () => {
    const beforeStart = new Date(startAtUtc.getTime() - 1);

    expect(isWithinWindow(beforeStart, startAtUtc, endAtUtc)).toBe(false);
  });

  it('returns true at exact startAtUtc', () => {
    expect(isWithinWindow(startAtUtc, startAtUtc, endAtUtc)).toBe(true);
  });

  it('returns true inside the window', () => {
    const inside = new Date('2026-12-18T12:00:00.000Z');

    expect(isWithinWindow(inside, startAtUtc, endAtUtc)).toBe(true);
  });

  it('returns true 1ms before endAtUtc', () => {
    const justBeforeEnd = new Date(endAtUtc.getTime() - 1);

    expect(isWithinWindow(justBeforeEnd, startAtUtc, endAtUtc)).toBe(true);
  });

  it('returns false at exact endAtUtc', () => {
    expect(isWithinWindow(endAtUtc, startAtUtc, endAtUtc)).toBe(false);
  });

  it('returns false after endAtUtc', () => {
    const afterEnd = new Date(endAtUtc.getTime() + 1);

    expect(isWithinWindow(afterEnd, startAtUtc, endAtUtc)).toBe(false);
  });

  it('returns true for a far future date when endAtUtc is null', () => {
    const farFuture = new Date('2099-12-31T23:59:59.999Z');

    expect(isWithinWindow(farFuture, startAtUtc, null)).toBe(true);
  });

  it('returns false before startAtUtc when endAtUtc is null', () => {
    const beforeStart = new Date(startAtUtc.getTime() - 1);

    expect(isWithinWindow(beforeStart, startAtUtc, null)).toBe(false);
  });
});

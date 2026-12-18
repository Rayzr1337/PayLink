import type { ClockPort } from '../clock';

export class FixedClock implements ClockPort {
  private current: Date;

  constructor(now: Date | string = new Date('2026-01-01T00:00:00.000Z')) {
    this.current = new Date(now);
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(now: Date | string): void {
    this.current = new Date(now);
  }

  advance(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}

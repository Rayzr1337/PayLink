import { DomainError } from '../../../shared/errors';

export interface FeeWindowConfig {
  readonly startAtUtc?: Date;
  readonly endAtUtc?: Date | null;
}

export class InvalidFeeWindowError extends DomainError {
  constructor(message = 'Invalid fee window') {
    super('INVALID_FEE_WINDOW', message);
  }
}

export function isWithinWindow(
  at: Date,
  startAtUtc: Date,
  endAtUtc: Date | null,
): boolean {
  const time = at.getTime();
  if (time < startAtUtc.getTime()) {
    return false;
  }
  if (endAtUtc !== null && time >= endAtUtc.getTime()) {
    return false;
  }
  return true;
}

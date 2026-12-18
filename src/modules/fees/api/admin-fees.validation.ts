import Decimal from 'decimal.js';
import { BusinessRuleError } from '../../../shared/errors';
import { Money } from '../../../shared/money';

export function requireActorId(actorId: unknown): string {
  return requireNonEmptyString(actorId, 'ACTOR_REQUIRED', 'Actor ID');
}

export function requireRequestBody(
  dto: unknown,
): asserts dto is Record<string, unknown> {
  if (!dto || typeof dto !== 'object') {
    throw new BusinessRuleError('INVALID_DTO', 'Request body is required');
  }
}

export function requireNonEmptyString(
  value: unknown,
  rule: string,
  field: string,
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BusinessRuleError(rule, `${field} is required`);
  }
  return value.trim();
}

export function requireReason(reason: unknown): string {
  if (typeof reason !== 'string' || reason.trim().length === 0) {
    throw new BusinessRuleError(
      'REASON_REQUIRED',
      'A non-empty reason is required',
    );
  }
  return reason.trim();
}

export function parseUtcDate(value: unknown, field: string): Date {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BusinessRuleError('INVALID_DTO', `${field} must be an ISO date`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BusinessRuleError('INVALID_DTO', `${field} is not a valid date`);
  }
  return date;
}

export function parseNonNegativeMoney(value: unknown, field: string): Money {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BusinessRuleError(
      'INVALID_DTO',
      `${field} must be a non-empty money string`,
    );
  }

  let parsed: Money;
  try {
    parsed = Money.of(value);
  } catch {
    throw new BusinessRuleError('INVALID_DTO', `${field} is not valid money`);
  }

  if (parsed.isNegative()) {
    throw new BusinessRuleError(
      'INVALID_DTO',
      `${field} must not be negative`,
    );
  }

  return parsed;
}

export function parsePercentagePoints(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BusinessRuleError(
      'INVALID_DTO',
      'value must be a percentage string',
    );
  }

  let decimal: Decimal;
  try {
    decimal = new Decimal(value.trim());
  } catch {
    throw new BusinessRuleError('INVALID_DTO', 'value is not a valid number');
  }

  if (!decimal.isFinite() || decimal.isNegative()) {
    throw new BusinessRuleError(
      'INVALID_DTO',
      'percentage value must be a non-negative finite number',
    );
  }

  return decimal.toFixed(2);
}

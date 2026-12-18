import { BusinessRuleError } from '../../../shared/errors';

export interface AccountSupportRequestDto {
  readonly reason: string;
}

export function requireSupportReason(body: unknown): string {
  if (typeof body !== 'object' || body === null) {
    throw invalidReason();
  }

  const reason = (body as Record<string, unknown>).reason;
  if (typeof reason !== 'string' || reason.trim().length === 0) {
    throw invalidReason();
  }

  return reason.trim();
}

function invalidReason(): BusinessRuleError {
  return new BusinessRuleError(
    'REASON_REQUIRED',
    'A non-empty reason is required',
  );
}

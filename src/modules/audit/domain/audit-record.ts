import { DomainError } from '../../../shared/errors';

export class InvalidAuditRecordError extends DomainError {
  constructor(message: string) {
    super('INVALID_AUDIT_RECORD', message);
  }
}

export interface AuditRecord {
  auditLogId: string;
  actorUserId: string;
  ledgerEntryId: string | null;
  whenUtc: Date;
  what: string;
  why: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
}

const DETAILS_SEPARATOR = ' | details=';

export function encodeAuditWhat(
  action: string,
  details?: Record<string, unknown>,
): string {
  if (!details || Object.keys(details).length === 0) {
    return action;
  }

  return `${action}${DETAILS_SEPARATOR}${JSON.stringify(details)}`;
}

export function decodeAuditWhat(what: string): {
  action: string;
  details?: Record<string, unknown>;
} {
  const separatorIndex = what.indexOf(DETAILS_SEPARATOR);

  if (separatorIndex === -1) {
    return { action: what };
  }

  try {
    const parsed: unknown = JSON.parse(
      what.slice(separatorIndex + DETAILS_SEPARATOR.length),
    );

    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return {
        action: what.slice(0, separatorIndex),
        details: parsed as Record<string, unknown>,
      };
    }
  } catch {
    return { action: what };
  }

  return { action: what };
}

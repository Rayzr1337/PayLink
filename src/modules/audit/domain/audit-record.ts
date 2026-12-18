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

import type { AuditRecord } from '../../domain/audit-record';

export type StoredAuditRecord = AuditRecord;

export interface AuditRepository {
  append(record: StoredAuditRecord): Promise<StoredAuditRecord>;
  findByEntity(
    entityType: string,
    entityId: string,
  ): Promise<StoredAuditRecord[]>;
  findByLedgerEntry(ledgerEntryId: string): Promise<StoredAuditRecord[]>;
}

export const AUDIT_REPOSITORY = Symbol('AUDIT_REPOSITORY');

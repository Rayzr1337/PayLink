import { Inject, Injectable } from '@nestjs/common';
import type {
  AuditEntryView,
  AuditQueryPort,
} from '../../../shared/ports';
import {
  AUDIT_REPOSITORY,
  type AuditRepository,
  type StoredAuditRecord,
} from './ports/audit-repository.port';

@Injectable()
export class AuditQueryService implements AuditQueryPort {
  constructor(
    @Inject(AUDIT_REPOSITORY)
    private readonly repository: AuditRepository,
  ) {}

  async findByEntity(input: {
    entityType: string;
    entityId: string;
  }): Promise<AuditEntryView[]> {
    const records = await this.repository.findByEntity(
      input.entityType,
      input.entityId,
    );
    return this.toViews(records);
  }

  async findByLedgerEntry(
    ledgerEntryId: string,
  ): Promise<AuditEntryView[]> {
    const records = await this.repository.findByLedgerEntry(ledgerEntryId);
    return this.toViews(records);
  }

  private toViews(records: StoredAuditRecord[]): AuditEntryView[] {
    return records.map((record) => this.toView(record));
  }

  private toView(record: StoredAuditRecord): AuditEntryView {
    return {
      id: record.auditLogId,
      actor: record.actorUserId,
      action: record.what,
      entityType: record.entityType,
      entityId: record.entityId,
      reason: record.why,
      ...(record.details !== undefined
        ? { details: { ...record.details } }
        : {}),
      at: record.whenUtc.toISOString(),
    };
  }
}

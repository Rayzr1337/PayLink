import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_REPOSITORY,
  type AuditRepository,
  type StoredAuditRecord,
} from './ports/audit-repository.port';

@Injectable()
export class AuditQueryService {
  constructor(
    @Inject(AUDIT_REPOSITORY)
    private readonly repository: AuditRepository,
  ) {}

  async findByEntity(
    entityType: string,
    entityId: string,
  ): Promise<StoredAuditRecord[]> {
    return this.repository.findByEntity(entityType, entityId);
  }

  async findByPayment(paymentId: string): Promise<StoredAuditRecord[]> {
    return this.repository.findByEntity('PAYMENT', paymentId);
  }

  async findByLedgerEntry(
    ledgerEntryId: string,
  ): Promise<StoredAuditRecord[]> {
    return this.repository.findByLedgerEntry(ledgerEntryId);
  }
}

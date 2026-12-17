import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { currentTransaction } from '../../../prisma/transaction-context';
import { PrismaService } from '../../../prisma/prisma.service';
import type { AuditRepository } from '../application/ports/audit-repository.port';
import {
  decodeAuditWhat,
  encodeAuditWhat,
  type AuditRecord,
} from '../domain/audit-record';

type AuditLogRow = {
  auditLogId: string;
  actorUserId: string;
  ledgerEntryId: string | null;
  whenUtc: Date;
  what: string;
  why: string;
  entityType: string;
  entityId: string;
};

@Injectable()
export class PrismaAuditRepository implements AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  async append(record: AuditRecord): Promise<AuditRecord> {
    const row = await this.client().auditLog.create({
      data: {
        auditLogId: record.auditLogId,
        actorUserId: record.actorUserId,
        ledgerEntryId: record.ledgerEntryId,
        whenUtc: record.whenUtc,
        what: encodeAuditWhat(record.what, record.details),
        why: record.why,
        entityType: record.entityType,
        entityId: record.entityId,
      },
    });

    return this.toRecord(row);
  }

  async findByEntity(
    entityType: string,
    entityId: string,
  ): Promise<AuditRecord[]> {
    const rows = await this.client().auditLog.findMany({
      where: { entityType, entityId },
      orderBy: [{ whenUtc: 'asc' }, { auditLogId: 'asc' }],
    });

    return rows.map((row) => this.toRecord(row));
  }

  async findByLedgerEntry(ledgerEntryId: string): Promise<AuditRecord[]> {
    const rows = await this.client().auditLog.findMany({
      where: { ledgerEntryId },
      orderBy: [{ whenUtc: 'asc' }, { auditLogId: 'asc' }],
    });

    return rows.map((row) => this.toRecord(row));
  }

  private client(): Prisma.TransactionClient | PrismaService {
    return currentTransaction() ?? this.prisma;
  }

  private toRecord(row: AuditLogRow): AuditRecord {
    const decoded = decodeAuditWhat(row.what);

    return {
      auditLogId: row.auditLogId,
      actorUserId: row.actorUserId,
      ledgerEntryId: row.ledgerEntryId,
      whenUtc: new Date(row.whenUtc.getTime()),
      what: decoded.action,
      why: row.why,
      entityType: row.entityType,
      entityId: row.entityId,
      details: decoded.details,
    };
  }
}

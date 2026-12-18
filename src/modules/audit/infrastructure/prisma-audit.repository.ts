import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { currentTransaction } from '../../../prisma/transaction-context';
import { PrismaService } from '../../../prisma/prisma.service';
import type { AuditRepository } from '../application/ports/audit-repository.port';
import type { AuditRecord } from '../domain/audit-record';

type AuditLogRow = Prisma.AuditLogGetPayload<object>;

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
        what: record.what,
        why: record.why,
        ...(record.details !== undefined
          ? { details: record.details as Prisma.InputJsonValue }
          : {}),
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
    const details = this.toDetails(row.details);

    return {
      auditLogId: row.auditLogId,
      actorUserId: row.actorUserId,
      ledgerEntryId: row.ledgerEntryId,
      whenUtc: new Date(row.whenUtc.getTime()),
      what: row.what,
      why: row.why,
      entityType: row.entityType,
      entityId: row.entityId,
      ...(details !== undefined ? { details } : {}),
    };
  }

  private toDetails(
    value: Prisma.JsonValue | null,
  ): Record<string, unknown> | undefined {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return undefined;
    }
    return { ...(value as Record<string, unknown>) };
  }
}

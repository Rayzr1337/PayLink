import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { ClockPort } from '../../../shared/clock';
import { CLOCK_PORT, type AuditPort } from '../../../shared/ports';
import {
  InvalidAuditRecordError,
  type AuditRecord,
} from '../domain/audit-record';
import {
  AUDIT_REPOSITORY,
  type AuditRepository,
} from './ports/audit-repository.port';

type AuditRecordInput = Parameters<AuditPort['record']>[0];

@Injectable()
export class AuditService implements AuditPort {
  constructor(
    @Inject(AUDIT_REPOSITORY)
    private readonly repository: AuditRepository,
    @Inject(CLOCK_PORT)
    private readonly clock: ClockPort,
  ) {}

  async record(input: AuditRecordInput): Promise<void> {
    const record = this.buildRecord(input);
    await this.repository.append(record);
  }

  private buildRecord(input: AuditRecordInput): AuditRecord {
    const actor = this.requireText(input.actor, 'actor');
    const action = this.requireText(input.action, 'action');
    const entityType = this.requireText(input.entityType, 'entityType');
    const entityId = this.requireText(input.entityId, 'entityId');
    const reason = this.requireText(input.reason, 'reason');
    const whenUtc = this.resolveTimestamp(input.at);

    if (
      input.details !== undefined &&
      (input.details === null ||
        typeof input.details !== 'object' ||
        Array.isArray(input.details))
    ) {
      throw new InvalidAuditRecordError('Audit details must be an object');
    }

    return {
      auditLogId: randomUUID(),
      actorUserId: actor,
      ledgerEntryId: null,
      whenUtc,
      what: action,
      why: reason,
      entityType,
      entityId,
      details: input.details ? { ...input.details } : undefined,
    };
  }

  private requireText(value: string, field: string): string {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new InvalidAuditRecordError(`Audit ${field} is required`);
    }
    return value.trim();
  }

  private resolveTimestamp(at: Date | undefined): Date {
    const timestamp = at ?? this.clock.now();

    if (!(timestamp instanceof Date) || Number.isNaN(timestamp.getTime())) {
      throw new InvalidAuditRecordError('Audit timestamp must be a valid date');
    }

    return new Date(timestamp.getTime());
  }
}

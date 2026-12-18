import type {
  AuditEntryView,
  AuditPort,
  AuditQueryPort,
} from '../ports';

export type AuditInput = Parameters<AuditPort['record']>[0];

interface StoredAuditEntry {
  readonly id: string;
  readonly actor: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly reason: string;
  readonly details?: Record<string, unknown>;
  readonly at: Date;
}

export class InMemoryAudit implements AuditPort, AuditQueryPort {
  private readonly recorded: StoredAuditEntry[] = [];
  private entryCounter = 0;

  snapshot(): () => void {
    const entries = this.recorded.map((entry) => ({
      ...entry,
      at: new Date(entry.at),
      ...this.copyDetails(entry.details),
    }));
    const entryCounter = this.entryCounter;
    return () => {
      this.recorded.splice(0, this.recorded.length, ...entries);
      this.entryCounter = entryCounter;
    };
  }

  constructor(entries: AuditInput[] = []) {
    for (const entry of entries) {
      this.recorded.push(this.toStoredEntry(entry));
    }
  }

  async record(entry: AuditInput): Promise<void> {
    this.recorded.push(this.toStoredEntry(entry));
  }

  get entries(): AuditInput[] {
    return this.recorded.map((entry) => this.toAuditInput(entry));
  }

  async findByEntity(input: {
    entityType: string;
    entityId: string;
  }): Promise<AuditEntryView[]> {
    return this.recorded
      .filter(
        (entry) =>
          entry.entityType === input.entityType &&
          entry.entityId === input.entityId,
      )
      .map((entry) => this.toAuditEntryView(entry));
  }

  private toStoredEntry(entry: AuditInput): StoredAuditEntry {
    this.entryCounter += 1;
    return {
      id: `audit-${this.entryCounter}`,
      actor: entry.actor,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      reason: entry.reason,
      at: entry.at ? new Date(entry.at.getTime()) : new Date(),
      ...this.copyDetails(entry.details),
    };
  }

  private toAuditInput(entry: StoredAuditEntry): AuditInput {
    return {
      actor: entry.actor,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      reason: entry.reason,
      at: new Date(entry.at.getTime()),
      ...this.copyDetails(entry.details),
    };
  }

  private toAuditEntryView(entry: StoredAuditEntry): AuditEntryView {
    return {
      id: entry.id,
      actor: entry.actor,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      reason: entry.reason,
      ...this.copyDetails(entry.details),
      at: entry.at.toISOString(),
    };
  }

  private copyDetails(details?: Record<string, unknown>): {
    details?: Record<string, unknown>;
  } {
    return details ? { details: { ...details } } : {};
  }
}

import type { AuditPort } from '../ports';

export type AuditInput = Parameters<AuditPort['record']>[0];

export class InMemoryAudit implements AuditPort {
  private readonly recorded: AuditInput[] = [];

  constructor(entries: AuditInput[] = []) {
    for (const entry of entries) {
      this.recorded.push(this.copy(entry));
    }
  }

  async record(entry: AuditInput): Promise<void> {
    this.recorded.push(this.copy(entry));
  }

  get entries(): AuditInput[] {
    return this.recorded.map((entry) => this.copy(entry));
  }

  private copy(entry: AuditInput): AuditInput {
    return {
      ...entry,
      at: entry.at ? new Date(entry.at.getTime()) : undefined,
      details: entry.details ? { ...entry.details } : undefined,
    };
  }
}

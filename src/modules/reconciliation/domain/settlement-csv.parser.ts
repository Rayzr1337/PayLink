import { DomainError } from '../../../shared/errors';
import type { Money } from '../../../shared/money';

export type SettlementRowStatus = 'PAID' | 'REFUSED';

export interface ParsedSettlementRow {
  readonly reference: string;
  readonly billerCode: string;
  readonly amount: Money;
  readonly status: SettlementRowStatus;
  readonly paidAt: Date;
}

export class InvalidSettlementCsvError extends DomainError {
  constructor(message: string) {
    super('INVALID_SETTLEMENT_CSV', message);
  }
}

export function parseSettlementCsv(_csv: string): ParsedSettlementRow[] {
  throw new Error('not implemented');
}

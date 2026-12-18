import { DomainError } from '../../../shared/errors';
import { Money } from '../../../shared/money';

export type SettlementRowStatus = 'PAID' | 'REFUSED';

export interface ParsedSettlementRow {
  readonly reference: string;
  readonly billerCode: string;
  readonly amount: Money;
  readonly status: SettlementRowStatus;
  readonly paidAt: Date;
}

const HEADER = 'reference,billerCode,amount,status,paidAt';

export class InvalidSettlementCsvError extends DomainError {
  constructor(message: string) {
    super('INVALID_SETTLEMENT_CSV', message);
  }
}

export function parseSettlementCsv(csv: string): ParsedSettlementRow[] {
  const lines = csv
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0 || lines[0].trim() !== HEADER) {
    throw new InvalidSettlementCsvError('Invalid settlement CSV header');
  }

  return lines.slice(1).map((line, index) => parseRow(line, index + 2));
}

function parseRow(line: string, lineNumber: number): ParsedSettlementRow {
  const columns = line.split(',').map((column) => column.trim());
  if (columns.length !== 5) {
    throw new InvalidSettlementCsvError(
      `Invalid column count on line ${lineNumber}`,
    );
  }

  const [reference, billerCode, amountText, statusText, paidAtText] = columns;

  if (reference.length === 0 || billerCode.length === 0) {
    throw new InvalidSettlementCsvError(
      `Missing reference or billerCode on line ${lineNumber}`,
    );
  }

  if (statusText !== 'PAID' && statusText !== 'REFUSED') {
    throw new InvalidSettlementCsvError(
      `Invalid status on line ${lineNumber}: ${statusText}`,
    );
  }

  const amount = parseAmount(amountText, lineNumber);
  const paidAt = parsePaidAt(paidAtText, lineNumber);

  return { reference, billerCode, amount, status: statusText, paidAt };
}

function parseAmount(amountText: string, lineNumber: number): Money {
  let amount: Money;
  try {
    amount = Money.of(amountText);
  } catch {
    throw new InvalidSettlementCsvError(
      `Invalid amount on line ${lineNumber}: ${amountText}`,
    );
  }

  if (amount.isNegative()) {
    throw new InvalidSettlementCsvError(
      `Negative amount on line ${lineNumber}: ${amountText}`,
    );
  }

  return amount;
}

function parsePaidAt(paidAtText: string, lineNumber: number): Date {
  const paidAt = new Date(paidAtText);
  if (Number.isNaN(paidAt.getTime())) {
    throw new InvalidSettlementCsvError(
      `Invalid paidAt timestamp on line ${lineNumber}: ${paidAtText}`,
    );
  }
  return paidAt;
}

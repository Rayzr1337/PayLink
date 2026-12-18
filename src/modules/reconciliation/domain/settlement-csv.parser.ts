import {
  InvalidSettlementCsvError,
  parseSettlementRow,
  type ParsedSettlementRow,
} from './settlement-csv.row';

export { InvalidSettlementCsvError } from './settlement-csv.row';
export type { ParsedSettlementRow, SettlementRowStatus } from './settlement-csv.row';

const HEADER = 'reference,billerCode,amount,status,paidAt';

export function parseSettlementCsv(csv: string): ParsedSettlementRow[] {
  const lines = csv
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0 || lines[0].trim() !== HEADER) {
    throw new InvalidSettlementCsvError('Invalid settlement CSV header');
  }

  return lines.slice(1).map((line, index) => parseSettlementRow(line, index + 2));
}

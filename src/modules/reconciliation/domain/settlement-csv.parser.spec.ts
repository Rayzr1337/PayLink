import { DomainError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import {
  InvalidSettlementCsvError,
  parseSettlementCsv,
} from './settlement-csv.parser';

describe('parseSettlementCsv', () => {
  it('parses valid PAID and REFUSED settlement CSV rows with Money amounts and UTC dates', () => {
    const csv = [
      'reference,billerCode,amount,status,paidAt',
      'PL-20261218-00000001,ELECTROCO,100.50,PAID,2026-12-18T10:00:00.000Z',
      'PL-20261218-00000002,ELECTROCO,45.00,REFUSED,2026-12-18T10:05:00.000Z',
    ].join('\n');

    const rows = parseSettlementCsv(csv);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      reference: 'PL-20261218-00000001',
      billerCode: 'ELECTROCO',
      amount: Money.of('100.50'),
      status: 'PAID',
      paidAt: new Date('2026-12-18T10:00:00.000Z'),
    });
    expect(rows[0].amount).toBeInstanceOf(Money);
    expect(rows[1].status).toBe('REFUSED');
    expect(rows[1].amount.toString()).toBe('45.00');
  });

  it('throws a DomainError when the CSV header is wrong', () => {
    const badHeaderCsv = [
      'ref,biller,total,status,paidAt',
      'PL-20261218-00000001,ELECTROCO,100.00,PAID,2026-12-18T10:00:00.000Z',
    ].join('\n');

    expect(() => parseSettlementCsv(badHeaderCsv)).toThrow(DomainError);
    expect(() => parseSettlementCsv(badHeaderCsv)).toThrow(
      InvalidSettlementCsvError,
    );
  });

  it('throws a DomainError when amount is invalid or negative', () => {
    const badAmountCsv = [
      'reference,billerCode,amount,status,paidAt',
      'PL-20261218-00000001,ELECTROCO,not-a-number,PAID,2026-12-18T10:00:00.000Z',
    ].join('\n');
    const negativeAmountCsv = [
      'reference,billerCode,amount,status,paidAt',
      'PL-20261218-00000001,ELECTROCO,-10.00,PAID,2026-12-18T10:00:00.000Z',
    ].join('\n');

    expect(() => parseSettlementCsv(badAmountCsv)).toThrow(DomainError);
    expect(() => parseSettlementCsv(negativeAmountCsv)).toThrow(DomainError);
  });

  it('throws a DomainError when status is neither PAID nor REFUSED', () => {
    const badStatusCsv = [
      'reference,billerCode,amount,status,paidAt',
      'PL-20261218-00000001,ELECTROCO,100.00,PENDING,2026-12-18T10:00:00.000Z',
    ].join('\n');

    expect(() => parseSettlementCsv(badStatusCsv)).toThrow(DomainError);
  });

  it('throws a DomainError when paidAt is not a valid ISO timestamp', () => {
    const badDateCsv = [
      'reference,billerCode,amount,status,paidAt',
      'PL-20261218-00000001,ELECTROCO,100.00,PAID,not-a-date',
    ].join('\n');

    expect(() => parseSettlementCsv(badDateCsv)).toThrow(DomainError);
  });
});

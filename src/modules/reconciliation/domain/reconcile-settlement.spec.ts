import { Money } from '../../../shared/money';
import {
  reconcileSettlement,
  type ReconcilePaymentSnapshot,
} from './reconcile-settlement';
import type { ParsedSettlementRow } from './settlement-csv.parser';

describe('reconcileSettlement', () => {
  const paidAt = new Date('2026-12-18T10:00:00.000Z');

  it('matches PAID row against COMPLETED payment with equal billAmount and records no difference', () => {
    const rows: ParsedSettlementRow[] = [
      {
        reference: 'PL-20261218-00000001',
        billerCode: 'ELECTROCO',
        amount: Money.of('100.00'),
        status: 'PAID',
        paidAt,
      },
    ];
    const payments = new Map<string, ReconcilePaymentSnapshot>([
      [
        'PL-20261218-00000001',
        {
          reference: 'PL-20261218-00000001',
          billerCode: 'ELECTROCO',
          billAmount: Money.of('100.00'),
          status: 'COMPLETED',
        },
      ],
    ]);

    const outcome = reconcileSettlement(rows, payments, []);

    expect(outcome.billerResultActions).toHaveLength(0);
    expect(outcome.differences).toHaveLength(0);
  });

  describe('Hard Case 7: settlement PAID but payment FAILED', () => {
    it('flags a ReconciliationDifference with readable details and emits NO applyBillerResult action', () => {
      const rows: ParsedSettlementRow[] = [
        {
          reference: 'PL-20261218-00000007',
          billerCode: 'ELECTROCO',
          amount: Money.of('120.00'),
          status: 'PAID',
          paidAt,
        },
      ];
      const payments = new Map<string, ReconcilePaymentSnapshot>([
        [
          'PL-20261218-00000007',
          {
            reference: 'PL-20261218-00000007',
            billerCode: 'ELECTROCO',
            billAmount: Money.of('120.00'),
            status: 'FAILED',
          },
        ],
      ]);

      const outcome = reconcileSettlement(rows, payments, []);

      expect(outcome.billerResultActions).toHaveLength(0);
      expect(outcome.differences).toHaveLength(1);
      expect(outcome.differences[0].externalReference).toBe(
        'PL-20261218-00000007',
      );
      expect(outcome.differences[0].amount).toEqual(Money.of('120.00'));
      expect(outcome.differences[0].details.length).toBeGreaterThan(0);
    });
  });

  it('resolves PAID + UNKNOWN as CONFIRMED and REFUSED + UNKNOWN as REFUSED with source SETTLEMENT', () => {
    const rows: ParsedSettlementRow[] = [
      {
        reference: 'PL-20261218-00000002',
        billerCode: 'ELECTROCO',
        amount: Money.of('100.00'),
        status: 'PAID',
        paidAt,
      },
      {
        reference: 'PL-20261218-00000003',
        billerCode: 'ELECTROCO',
        amount: Money.of('75.00'),
        status: 'REFUSED',
        paidAt,
      },
    ];
    const payments = new Map<string, ReconcilePaymentSnapshot>([
      [
        'PL-20261218-00000002',
        {
          reference: 'PL-20261218-00000002',
          billerCode: 'ELECTROCO',
          billAmount: Money.of('100.00'),
          status: 'UNKNOWN',
        },
      ],
      [
        'PL-20261218-00000003',
        {
          reference: 'PL-20261218-00000003',
          billerCode: 'ELECTROCO',
          billAmount: Money.of('75.00'),
          status: 'UNKNOWN',
        },
      ],
    ]);

    const outcome = reconcileSettlement(rows, payments, []);

    expect(outcome.differences).toHaveLength(0);
    expect(outcome.billerResultActions).toEqual([
      {
        reference: 'PL-20261218-00000002',
        outcome: 'CONFIRMED',
        source: 'SETTLEMENT',
      },
      {
        reference: 'PL-20261218-00000003',
        outcome: 'REFUSED',
        source: 'SETTLEMENT',
        reason: expect.any(String),
      },
    ]);
  });

  it('flags a difference when settlement amount differs from payment billAmount', () => {
    const rows: ParsedSettlementRow[] = [
      {
        reference: 'PL-20261218-00000004',
        billerCode: 'ELECTROCO',
        amount: Money.of('102.50'),
        status: 'PAID',
        paidAt,
      },
    ];
    const payments = new Map<string, ReconcilePaymentSnapshot>([
      [
        'PL-20261218-00000004',
        {
          reference: 'PL-20261218-00000004',
          billerCode: 'ELECTROCO',
          billAmount: Money.of('100.00'),
          status: 'COMPLETED',
        },
      ],
    ]);

    const outcome = reconcileSettlement(rows, payments, []);

    expect(outcome.billerResultActions).toHaveLength(0);
    expect(outcome.differences).toHaveLength(1);
    expect(outcome.differences[0].externalReference).toBe(
      'PL-20261218-00000004',
    );
    expect(outcome.differences[0].details.length).toBeGreaterThan(0);
  });

  it('flags a difference when settlement reference is unknown to PayLink', () => {
    const rows: ParsedSettlementRow[] = [
      {
        reference: 'PL-20261218-99999999',
        billerCode: 'ELECTROCO',
        amount: Money.of('50.00'),
        status: 'PAID',
        paidAt,
      },
    ];

    const outcome = reconcileSettlement(rows, new Map(), []);

    expect(outcome.billerResultActions).toHaveLength(0);
    expect(outcome.differences).toHaveLength(1);
    expect(outcome.differences[0].externalReference).toBe(
      'PL-20261218-99999999',
    );
    expect(outcome.differences[0].amount).toEqual(Money.of('50.00'));
    expect(outcome.differences[0].details.length).toBeGreaterThan(0);
  });

  it('marks UNKNOWN payments absent from the settlement file as REFUSED with source SETTLEMENT', () => {
    const outcome = reconcileSettlement([], new Map(), [
      { reference: 'PL-20261218-00000005', billAmount: Money.of('80.00') },
    ]);

    expect(outcome.billerResultActions).toEqual([
      {
        reference: 'PL-20261218-00000005',
        outcome: 'REFUSED',
        source: 'SETTLEMENT',
        reason: expect.any(String),
      },
    ]);
  });
});

import { Injectable } from '@nestjs/common';
import type { ReconciliationDifference } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { Money } from '../../../shared/money';
import type {
  ReconciliationDifferenceEntity,
  ReconciliationDifferenceRepository,
} from '../application/reconciliation.repositories';

@Injectable()
export class PrismaReconciliationDifferenceRepository
  implements ReconciliationDifferenceRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async createMany(
    differences: ReadonlyArray<
      Omit<ReconciliationDifferenceEntity, 'differenceId'>
    >,
  ): Promise<ReconciliationDifferenceEntity[]> {
    if (differences.length === 0) {
      return [];
    }

    const created = await this.prisma.$transaction(
      differences.map((difference) =>
        this.prisma.reconciliationDifference.create({
          data: {
            reportId: difference.reportId,
            settlementRecordId: difference.settlementRecordId,
            paymentId: difference.paymentId,
            differenceType: difference.differenceType,
            amount: difference.amount.toString(),
            details: difference.details,
          },
        }),
      ),
    );

    return created.map((row) => this.toEntity(row));
  }

  async findByReportId(
    reportId: string,
  ): Promise<ReconciliationDifferenceEntity[]> {
    const rows = await this.prisma.reconciliationDifference.findMany({
      where: { reportId },
    });
    return rows.map((row) => this.toEntity(row));
  }

  private toEntity(
    row: ReconciliationDifference,
  ): ReconciliationDifferenceEntity {
    return {
      differenceId: row.differenceId,
      reportId: row.reportId,
      settlementRecordId: row.settlementRecordId,
      paymentId: row.paymentId,
      differenceType: row.differenceType,
      amount: Money.of(row.amount.toString()),
      details: row.details,
    };
  }
}

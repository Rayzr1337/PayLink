import { Injectable } from '@nestjs/common';
import type { SettlementRecord } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { Money } from '../../../shared/money';
import type {
  SettlementRecordEntity,
  SettlementRecordRepository,
} from '../application/reconciliation.repositories';

@Injectable()
export class PrismaSettlementRecordRepository
  implements SettlementRecordRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async createMany(
    records: ReadonlyArray<Omit<SettlementRecordEntity, 'settlementRecordId'>>,
  ): Promise<SettlementRecordEntity[]> {
    if (records.length === 0) {
      return [];
    }

    const created = await this.prisma.$transaction(
      records.map((record) =>
        this.prisma.settlementRecord.create({
          data: {
            billerId: record.billerId,
            reportId: record.reportId,
            paymentId: record.paymentId,
            externalReference: record.externalReference,
            amount: record.amount.toString(),
            settledAtUtc: record.settledAtUtc,
          },
        }),
      ),
    );

    return created.map((row) => this.toEntity(row));
  }

  async findByReportId(reportId: string): Promise<SettlementRecordEntity[]> {
    const rows = await this.prisma.settlementRecord.findMany({
      where: { reportId },
    });
    return rows.map((row) => this.toEntity(row));
  }

  private toEntity(row: SettlementRecord): SettlementRecordEntity {
    return {
      settlementRecordId: row.settlementRecordId,
      billerId: row.billerId,
      reportId: row.reportId,
      paymentId: row.paymentId,
      externalReference: row.externalReference,
      amount: Money.of(row.amount.toString()),
      settledAtUtc: row.settledAtUtc,
    };
  }
}

import { Injectable } from '@nestjs/common';
import type { ReconciliationReport } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  ReconciliationReportEntity,
  ReconciliationReportRepository,
} from '../application/reconciliation.repositories';

@Injectable()
export class PrismaReconciliationReportRepository
  implements ReconciliationReportRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async create(input: {
    billerId: string;
    reportDateUtc: Date;
    createdAtUtc: Date;
  }): Promise<ReconciliationReportEntity> {
    const row = await this.prisma.reconciliationReport.create({
      data: {
        billerId: input.billerId,
        reportDateUtc: input.reportDateUtc,
        createdAtUtc: input.createdAtUtc,
      },
    });
    return this.toEntity(row);
  }

  async findById(reportId: string): Promise<ReconciliationReportEntity | null> {
    const row = await this.prisma.reconciliationReport.findUnique({
      where: { reportId },
    });
    return row ? this.toEntity(row) : null;
  }

  private toEntity(row: ReconciliationReport): ReconciliationReportEntity {
    return {
      reportId: row.reportId,
      billerId: row.billerId,
      reportDateUtc: row.reportDateUtc,
      createdAtUtc: row.createdAtUtc,
    };
  }
}

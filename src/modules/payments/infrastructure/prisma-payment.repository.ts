import { Injectable } from '@nestjs/common';
import { Prisma, $Enums } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { Payment } from '../domain/payment';
import type { PaymentStatus } from '../domain/payment-status';
import {
  DuplicatePaymentError,
  ConcurrentTransitionError,
  type PaymentRepository,
} from '../application/payment-repository';
import { Money } from '../../../shared/money';
import { toDomain } from './payment-mapper';

const COUNTED_STATUSES = [
  'FUNDS_HELD',
  'SENT_TO_BILLER',
  'UNKNOWN',
  'COMPLETED',
] as $Enums.PaymentStatus[];

@Injectable()
export class PrismaPaymentRepository implements PaymentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(payment: Payment): Promise<void> {
    const now = new Date();
    const data = {
      paymentId: payment.id,
      reference: payment.reference,
      userId: payment.userId,
      agentUserId: payment.agentUserId ?? null,
      billerServiceId: payment.serviceId,
      idempotencyKey: payment.idempotencyKey,
      channel: payment.channel as $Enums.PaymentChannel,
      status: payment.status as $Enums.PaymentStatus,
      customerInputs: payment.customerInputs as Prisma.InputJsonValue,
      billAmount: new Prisma.Decimal(payment.billAmount.toString()),
      serviceFee: new Prisma.Decimal(payment.fee.toString()),
      totalAmount: new Prisma.Decimal(payment.total().toString()),
      requestHash: payment.requestHash,
      billerReference: payment.billerReference ?? null,
      billerCode: payment.billerCode,
      statusHistory: {
        create: payment.pendingHistory.map((entry, index) => ({
          status: entry.to as $Enums.PaymentStatus,
          reason: entry.reason,
          changedAtUtc: new Date(now.getTime() + index),
        })),
      },
    };

    try {
      await this.prisma.payment.create({ data });
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        throw new DuplicatePaymentError();
      }
      throw error;
    }

    payment.markHistoryPersisted();
  }

  async save(
    payment: Payment,
    expectedStatus: PaymentStatus,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.payment.updateMany({
        where: {
          paymentId: payment.id,
          status: expectedStatus as $Enums.PaymentStatus,
        },
        data: {
          status: payment.status as $Enums.PaymentStatus,
          customerInputs: payment.customerInputs as Prisma.InputJsonValue,
          billAmount: new Prisma.Decimal(payment.billAmount.toString()),
          serviceFee: new Prisma.Decimal(payment.fee.toString()),
          totalAmount: new Prisma.Decimal(payment.total().toString()),
          requestHash: payment.requestHash,
          billerReference: payment.billerReference ?? null,
          billerCode: payment.billerCode,
        },
      });

      if (result.count === 0) {
        throw new ConcurrentTransitionError();
      }

      const now = new Date();
      for (const [index, entry] of payment.pendingHistory.entries()) {
        await tx.paymentStatusHistory.create({
          data: {
            paymentId: payment.id,
            status: entry.to as $Enums.PaymentStatus,
            reason: entry.reason,
            changedAtUtc: new Date(now.getTime() + index),
          },
        });
      }

      payment.markHistoryPersisted();
    });
  }

  async findByReference(reference: string): Promise<Payment | null> {
    const row = await this.prisma.payment.findUnique({
      where: { reference },
      include: {
        statusHistory: {
          orderBy: [{ changedAtUtc: 'asc' }, { paymentStatusHistoryId: 'asc' }],
        },
      },
    });
    if (!row) return null;
    return toDomain(row);
  }

  async findByIdempotency(
    userId: string,
    key: string,
  ): Promise<Payment | null> {
    const row = await this.prisma.payment.findFirst({
      where: {
        userId,
        idempotencyKey: key,
      },
      include: {
        statusHistory: {
          orderBy: [{ changedAtUtc: 'asc' }, { paymentStatusHistoryId: 'asc' }],
        },
      },
    });
    if (!row) return null;
    return toDomain(row);
  }

  async countCreatedSince(userId: string, since: Date): Promise<number> {
    return this.prisma.payment.count({
      where: {
        userId,
        createdAtUtc: { gte: since },
      },
    });
  }

  async sumTotalsSince(userId: string, since: Date): Promise<Money> {
    const result = await this.prisma.payment.aggregate({
      where: {
        userId,
        createdAtUtc: { gte: since },
        status: { in: COUNTED_STATUSES },
      },
      _sum: {
        billAmount: true,
        serviceFee: true,
      },
    });

    const billTotal = result._sum.billAmount ?? new Prisma.Decimal(0);
    const feeTotal = result._sum.serviceFee ?? new Prisma.Decimal(0);
    return Money.of(billTotal.add(feeTotal).toString());
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: string }).code === 'P2002'
    );
  }
}
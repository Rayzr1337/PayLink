import { Injectable } from '@nestjs/common';
import { Prisma, $Enums } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { Payment } from '../domain/payment';
import type { PaymentStatus } from '../domain/payment-status';
import {
  DuplicatePaymentError,
  ConcurrentTransitionError,
  RefundRequestConflictError,
  type RefundRequestRecord,
  type PaymentRepository,
} from '../application/payment-repository';
import { Money } from '../../../shared/money';
import { toDomain } from './payment-mapper';
import { currentTransaction } from '../../../prisma/transaction-context';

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
    const saveWith = async (tx: Prisma.TransactionClient | PrismaService) => {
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
    };

    const transaction = currentTransaction();
    if (transaction) {
      await saveWith(transaction);
    } else {
      await this.prisma.$transaction(saveWith);
    }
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

  async listUnknownByBillerAndDate(
    billerCode: string,
    date: string,
  ): Promise<Payment[]> {
    const startAtUtc = new Date(`${date}T00:00:00.000Z`);
    if (
      Number.isNaN(startAtUtc.getTime()) ||
      startAtUtc.toISOString().slice(0, 10) !== date
    ) {
      throw new RangeError(`Invalid UTC date: ${date}`);
    }
    const endAtUtc = new Date(startAtUtc.getTime() + 24 * 60 * 60 * 1000);
    const rows = await this.prisma.payment.findMany({
      where: {
        billerCode,
        status: 'UNKNOWN',
        createdAtUtc: { gte: startAtUtc, lt: endAtUtc },
      },
      orderBy: [{ createdAtUtc: 'asc' }, { paymentId: 'asc' }],
      include: {
        statusHistory: {
          orderBy: [{ changedAtUtc: 'asc' }, { paymentStatusHistoryId: 'asc' }],
        },
      },
    });
    return rows.map(toDomain);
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

  async createRefundRequest(request: RefundRequestRecord): Promise<void> {
    try {
      await this.client().refundRequest.create({
        data: {
          refundRequestId: request.refundRequestId,
          paymentId: request.paymentId,
          requestedByUserId: request.requestedByUserId,
          reason: request.reason,
          status: request.status,
          requestedAtUtc: request.requestedAtUtc,
        },
      });
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        throw new RefundRequestConflictError();
      }
      throw error;
    }
  }

  async findRefundRequest(
    paymentId: string,
  ): Promise<RefundRequestRecord | null> {
    const request = await this.client().refundRequest.findUnique({
      where: { paymentId },
    });
    if (!request) return null;
    return {
      refundRequestId: request.refundRequestId,
      paymentId: request.paymentId,
      requestedByUserId: request.requestedByUserId,
      approvedByUserId: request.approvedByUserId ?? undefined,
      reason: request.reason,
      status: request.status,
      requestedAtUtc: request.requestedAtUtc,
      approvedAtUtc: request.approvedAtUtc ?? undefined,
    };
  }

  async approveRefundRequest(
    paymentId: string,
    approvedByUserId: string,
    approvedAtUtc: Date,
  ): Promise<void> {
    const update = () =>
      this.client().refundRequest.updateMany({
        where: { paymentId, status: 'REQUESTED' },
        data: {
          status: 'APPROVED',
          approvedByUserId,
          approvedAtUtc,
        },
      });

    const result = await update();
    if (result.count !== 1) {
      throw new RefundRequestConflictError();
    }
  }

  private client(): Prisma.TransactionClient | PrismaService {
    return currentTransaction() ?? this.prisma;
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: string }).code === 'P2002'
    );
  }
}
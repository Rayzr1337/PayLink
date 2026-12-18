import { Prisma, $Enums } from '../../../../generated/prisma/client';
import { Money } from '../../../shared/money';
import { Payment } from '../domain/payment';
import { PaymentStatus } from '../domain/payment-status';

export function toDomain(
  row: Prisma.PaymentGetPayload<{
    include: { statusHistory: true };
  }>,
): Payment {
  const history = row.statusHistory
    .sort((a, b) => a.changedAtUtc.getTime() - b.changedAtUtc.getTime())
    .map((entry, index, all) => ({
      from: index === 0 ? PaymentStatus.INITIATED : (all[index - 1].status as PaymentStatus),
      to: entry.status as PaymentStatus,
      reason: entry.reason,
      at: entry.changedAtUtc,
    }));

  return Payment.restore({
    id: row.paymentId,
    reference: row.reference,
    userId: row.userId,
    agentUserId: row.agentUserId ?? undefined,
    serviceId: row.billerServiceId,
    billerCode: row.billerCode,
    channel: row.channel as 'APP' | 'AGENT_TERMINAL',
    idempotencyKey: row.idempotencyKey,
    requestHash: row.requestHash,
    billAmount: Money.of(row.billAmount.toString()),
    fee: Money.of(row.serviceFee.toString()),
    customerInputs: row.customerInputs as Record<string, string>,
    status: row.status as PaymentStatus,
    billerReference: row.billerReference ?? undefined,
    createdAt: row.createdAtUtc,
    history,
  });
}

export function toPrismaCreate(payment: Payment): Prisma.PaymentUncheckedCreateInput {
  return {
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
      create: payment.pendingHistory.map((entry) => ({
        status: entry.to as $Enums.PaymentStatus,
        reason: entry.reason,
      })),
    },
  };
}

export function toPrismaUpdate(
  payment: Payment,
): Prisma.PaymentUncheckedUpdateInput {
  return {
    status: payment.status as $Enums.PaymentStatus,
    customerInputs: payment.customerInputs as Prisma.InputJsonValue,
    billAmount: new Prisma.Decimal(payment.billAmount.toString()),
    serviceFee: new Prisma.Decimal(payment.fee.toString()),
    totalAmount: new Prisma.Decimal(payment.total().toString()),
    requestHash: payment.requestHash,
    billerReference: payment.billerReference ?? null,
    billerCode: payment.billerCode,
    statusHistory: {
      create: payment.pendingHistory.map((entry) => ({
        status: entry.to as $Enums.PaymentStatus,
        reason: entry.reason,
      })),
    },
  };
}
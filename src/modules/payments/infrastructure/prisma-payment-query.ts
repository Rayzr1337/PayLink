import { Injectable } from '@nestjs/common';
import type {
  PaymentLookupPort,
  PaymentQueryPort,
} from '../../../shared/ports';
import type { Money } from '../../../shared/money';
import { PrismaPaymentRepository } from './prisma-payment.repository';

@Injectable()
export class PrismaPaymentQuery
  implements PaymentQueryPort, PaymentLookupPort
{
  constructor(private readonly repository: PrismaPaymentRepository) {}

  async findByReference(reference: string) {
    const payment = await this.repository.findByReference(reference);
    if (!payment) {
      return null;
    }
    return {
      reference: payment.reference,
      billerCode: payment.billerCode,
      billAmount: payment.billAmount,
      status: payment.status,
    };
  }

  async listUnknownByBillerAndDate(billerCode: string, date: string) {
    const payments = await this.repository.listUnknownByBillerAndDate(
      billerCode,
      date,
    );
    return payments.map(({ reference, billAmount }) => ({
      reference,
      billAmount,
    }));
  }

  async countAttemptsSince(userId: string, since: Date): Promise<number> {
    return this.repository.countCreatedSince(userId, since);
  }

  async sumSpentToday(userId: string, utcDayStart: Date): Promise<Money> {
    return this.repository.sumTotalsSince(userId, utcDayStart);
  }
}
import { Injectable } from '@nestjs/common';
import type { PaymentQueryPort } from '../../../shared/ports';
import type { Money } from '../../../shared/money';
import { PrismaPaymentRepository } from './prisma-payment.repository';

@Injectable()
export class PrismaPaymentQuery implements PaymentQueryPort {
  constructor(private readonly repository: PrismaPaymentRepository) {}

  async countAttemptsSince(userId: string, since: Date): Promise<number> {
    return this.repository.countCreatedSince(userId, since);
  }

  async sumSpentToday(userId: string, utcDayStart: Date): Promise<Money> {
    return this.repository.sumTotalsSince(userId, utcDayStart);
  }
}
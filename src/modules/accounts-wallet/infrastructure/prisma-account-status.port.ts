import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../../../shared/errors';
import type {
  AccountStatus,
  AccountStatusPort,
} from '../application/ports/account-status.port';
import type { Prisma } from '../../../../generated/prisma/client';
import { currentTransaction } from '../../../prisma/transaction-context';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class PrismaAccountStatusPort implements AccountStatusPort {
  constructor(private readonly prisma: PrismaService) {}

  async getAccountStatus(userId: string): Promise<AccountStatus> {
    const row = await this.client().user.findUnique({
      where: { userId },
      select: {
        verificationLevel: true,
        isBlocked: true,
        blockedUntilUtc: true,
      },
    });
    if (!row) {
      throw new NotFoundError(`User ${userId} not found`);
    }

    return {
      verificationLevel: row.verificationLevel,
      blockedUntil: row.blockedUntilUtc,
      blockedBySupport: row.isBlocked && row.blockedUntilUtc === null,
    };
  }

  async blockAccount(input: {
    userId: string;
    until: Date | null;
    reason: string;
    actorId: string;
  }): Promise<void> {
    const result = await this.client().user.updateMany({
      where: { userId: input.userId },
      data: { isBlocked: true, blockedUntilUtc: input.until },
    });
    if (result.count === 0) {
      throw new NotFoundError(`User ${input.userId} not found`);
    }
  }

  async unblockAccount(input: {
    userId: string;
    reason: string;
    actorId: string;
  }): Promise<void> {
    const result = await this.client().user.updateMany({
      where: { userId: input.userId },
      data: { isBlocked: false, blockedUntilUtc: null },
    });
    if (result.count === 0) {
      throw new NotFoundError(`User ${input.userId} not found`);
    }
  }

  private client(): Prisma.TransactionClient | PrismaService {
    return currentTransaction() ?? this.prisma;
  }
}

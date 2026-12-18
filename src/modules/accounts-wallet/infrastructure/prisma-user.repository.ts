import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { currentTransaction } from '../../../prisma/transaction-context';
import type {
  UserRecord,
  UserRepository,
  UserRole,
  VerificationLevel,
} from '../application/ports/user-repository.port';
import { DuplicatePhoneError } from '../domain/errors/duplicate-phone.error';

const SYSTEM_USER_ID = '00000000-0000-4000-8000-000000000001';

type UserRow = Prisma.UserGetPayload<object>;

@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(userId: string): Promise<UserRecord | null> {
    const row = await this.client().user.findUnique({ where: { userId } });
    return row ? this.toRecord(row) : null;
  }

  async findByPhone(phone: string): Promise<UserRecord | null> {
    const row = await this.client().user.findUnique({ where: { phone } });
    return row ? this.toRecord(row) : null;
  }

  async findSystemUser(): Promise<UserRecord | null> {
    const client = this.client();
    const byId = await client.user.findUnique({
      where: { userId: SYSTEM_USER_ID },
    });
    if (byId) {
      return this.toRecord(byId);
    }

    const byName = await client.user.findFirst({
      where: { name: 'PayLink System', role: 'ADMIN' },
    });
    return byName ? this.toRecord(byName) : null;
  }

  async createCustomer(input: {
    fullName: string;
    phone: string;
    email?: string | null;
  }): Promise<{ user: UserRecord; walletId: string }> {
    try {
      const row = await this.client().user.create({
        data: {
          name: input.fullName,
          phone: input.phone,
          email: input.email ?? null,
          role: 'CUSTOMER',
          verificationLevel: 'BASIC',
          wallet: { create: {} },
        },
        include: { wallet: true },
      });

      if (!row.wallet) {
        throw new Error('Wallet was not created for the new customer');
      }

      return { user: this.toRecord(row), walletId: row.wallet.walletId };
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        (error as { code?: string }).code === 'P2002'
      ) {
        throw new DuplicatePhoneError();
      }
      throw error;
    }
  }

  async updateVerificationLevel(
    userId: string,
    level: VerificationLevel,
  ): Promise<UserRecord> {
    const row = await this.client().user.update({
      where: { userId },
      data: { verificationLevel: level },
    });
    return this.toRecord(row);
  }

  private client(): Prisma.TransactionClient | PrismaService {
    return currentTransaction() ?? this.prisma;
  }

  private toRecord(row: UserRow): UserRecord {
    return {
      userId: row.userId,
      name: row.name,
      phone: row.phone,
      email: row.email,
      role: row.role as UserRole,
      verificationLevel: row.verificationLevel as VerificationLevel,
    };
  }
}

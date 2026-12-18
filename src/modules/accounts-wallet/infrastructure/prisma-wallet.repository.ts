import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { IdempotencyConflictError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { PrismaService } from '../../../prisma/prisma.service';
import { currentTransaction } from '../../../prisma/transaction-context';
import {
  DuplicateTopUpKeyError,
  type LedgerEntryRecord,
  type WalletRecord,
  type WalletRepository,
} from '../application/ports/wallet-repository.port';
import type { LedgerEntryType } from '../domain/ledger/ledger-entry-effects';

type LedgerEntryRow = Prisma.LedgerEntryGetPayload<object>;

interface LockedWalletRow {
  walletId: string;
  userId: string;
}

@Injectable()
export class PrismaWalletRepository implements WalletRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findWalletByUserId(userId: string): Promise<WalletRecord | null> {
    return this.client().wallet.findUnique({ where: { userId } });
  }

  async lockWalletByUserId(userId: string): Promise<WalletRecord | null> {
    const rows = await this.client().$queryRaw<LockedWalletRow[]>`
      SELECT "walletId", "userId"
      FROM "Wallet"
      WHERE "userId" = ${userId}::uuid
      FOR UPDATE
    `;
    return rows[0] ? { walletId: rows[0].walletId, userId: rows[0].userId } : null;
  }

  async lockWalletByWalletId(
    walletId: string,
  ): Promise<WalletRecord | null> {
    const rows = await this.client().$queryRaw<LockedWalletRow[]>`
      SELECT "walletId", "userId"
      FROM "Wallet"
      WHERE "walletId" = ${walletId}::uuid
      FOR UPDATE
    `;
    return rows[0] ? { walletId: rows[0].walletId, userId: rows[0].userId } : null;
  }

  async findLedgerEntriesByWallet(
    walletId: string,
  ): Promise<LedgerEntryRecord[]> {
    const rows = await this.client().ledgerEntry.findMany({
      where: { walletId },
      orderBy: [{ createdAtUtc: 'asc' }, { ledgerEntryId: 'asc' }],
    });
    return rows.map((row) => this.toRecord(row));
  }

  async listLedgerEntriesPage(
    walletId: string,
    skip: number,
    take: number,
  ): Promise<{ items: LedgerEntryRecord[]; total: number }> {
    const client = this.client();
    const [rows, total] = await Promise.all([
      client.ledgerEntry.findMany({
        where: { walletId },
        orderBy: [{ createdAtUtc: 'desc' }, { ledgerEntryId: 'desc' }],
        skip,
        take,
      }),
      client.ledgerEntry.count({ where: { walletId } }),
    ]);
    return { items: rows.map((row) => this.toRecord(row)), total };
  }

  async findLedgerEntryByPayment(
    paymentId: string,
    type: LedgerEntryType,
  ): Promise<LedgerEntryRecord | null> {
    const row = await this.client().ledgerEntry.findFirst({
      where: { paymentId, type },
    });
    return row ? this.toRecord(row) : null;
  }

  async findTopUpByIdempotencyKey(
    walletId: string,
    idempotencyKey: string,
  ): Promise<LedgerEntryRecord | null> {
    const row = await this.client().ledgerEntry.findFirst({
      where: { walletId, idempotencyKey },
    });
    return row ? this.toRecord(row) : null;
  }

  async appendLedgerEntry(input: {
    walletId: string;
    paymentId?: string | null;
    type: LedgerEntryType;
    amount: string;
    idempotencyKey?: string | null;
  }): Promise<LedgerEntryRecord> {
    try {
      const row = await this.client().ledgerEntry.create({
        data: {
          walletId: input.walletId,
          paymentId: input.paymentId ?? null,
          idempotencyKey: input.idempotencyKey ?? null,
          type: input.type,
          amount: input.amount,
        },
      });
      return this.toRecord(row);
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        (error as { code?: string }).code === 'P2002'
      ) {
        if (input.idempotencyKey) {
          throw new DuplicateTopUpKeyError();
        }
        throw new IdempotencyConflictError(
          `Ledger entry already exists for payment ${input.paymentId ?? 'n/a'} and type ${input.type}`,
        );
      }
      throw error;
    }
  }

  private client(): Prisma.TransactionClient | PrismaService {
    return currentTransaction() ?? this.prisma;
  }

  private toRecord(row: LedgerEntryRow): LedgerEntryRecord {
    return {
      ledgerEntryId: row.ledgerEntryId,
      walletId: row.walletId,
      paymentId: row.paymentId,
      idempotencyKey: row.idempotencyKey,
      type: row.type as LedgerEntryType,
      amount: Money.of(row.amount.toString()).toString(),
      createdAtUtc: new Date(row.createdAtUtc.getTime()),
    };
  }
}

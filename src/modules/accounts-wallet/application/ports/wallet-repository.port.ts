import type { LedgerEntryType } from '../../domain/ledger/ledger-entry-effects';

export interface WalletRecord {
  walletId: string;
  userId: string;
}

export interface LedgerEntryRecord {
  ledgerEntryId: string;
  walletId: string;
  paymentId: string | null;
  idempotencyKey: string | null;
  type: LedgerEntryType;
  amount: string;
  createdAtUtc: Date;
}

export class DuplicateTopUpKeyError extends Error {
  constructor() {
    super('Top-up idempotency key already exists');
  }
}

export interface WalletRepository {
  findWalletByUserId(userId: string): Promise<WalletRecord | null>;
  lockWalletByUserId(userId: string): Promise<WalletRecord | null>;
  lockWalletByWalletId(walletId: string): Promise<WalletRecord | null>;
  findLedgerEntriesByWallet(walletId: string): Promise<LedgerEntryRecord[]>;
  listLedgerEntriesPage(
    walletId: string,
    skip: number,
    take: number,
  ): Promise<{ items: LedgerEntryRecord[]; total: number }>;
  findLedgerEntryByPayment(
    paymentId: string,
    type: LedgerEntryType,
  ): Promise<LedgerEntryRecord | null>;
  findTopUpByIdempotencyKey(
    walletId: string,
    idempotencyKey: string,
  ): Promise<LedgerEntryRecord | null>;
  appendLedgerEntry(input: {
    walletId: string;
    paymentId?: string | null;
    type: LedgerEntryType;
    amount: string;
    idempotencyKey?: string | null;
  }): Promise<LedgerEntryRecord>;
}

export const WALLET_REPOSITORY = Symbol('WALLET_REPOSITORY');

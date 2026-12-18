import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma } from '../../generated/prisma/client';

export type TransactionClient = Prisma.TransactionClient;

const transactionStorage = new AsyncLocalStorage<TransactionClient>();

export function currentTransaction(): TransactionClient | undefined {
  return transactionStorage.getStore();
}

export function runWithTransaction<T>(
  tx: TransactionClient,
  fn: () => Promise<T>,
): Promise<T> {
  return transactionStorage.run(tx, fn);
}

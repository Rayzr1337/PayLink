import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  currentTransaction,
  runWithTransaction,
} from '../../../prisma/transaction-context';
import type { TransactionRunner } from '../application/ports/transaction-runner.port';

@Injectable()
export class PrismaTransactionRunner implements TransactionRunner {
  constructor(private readonly prisma: PrismaService) {}

  run<T>(fn: () => Promise<T>): Promise<T> {
    if (currentTransaction()) {
      return fn();
    }

    return this.prisma.$transaction(
      (tx) => runWithTransaction(tx, fn),
      { maxWait: 10000, timeout: 15000 },
    );
  }
}

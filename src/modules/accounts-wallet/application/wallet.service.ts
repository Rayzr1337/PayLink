import { Inject, Injectable } from '@nestjs/common';
import {
  BusinessRuleError,
  ForbiddenError,
  IdempotencyConflictError,
  InvalidTransitionError,
  NotFoundError,
} from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { AUDIT_PORT, type AuditPort, type WalletPort } from '../../../shared/ports';
import { calculateWalletBalances } from '../domain/ledger/ledger-balance-calculator';
import {
  assertNonNegativeAmount,
  assertPositiveAmount,
  assertSufficientAvailable,
  assertValidIdempotencyKey,
} from '../domain/wallet/wallet-rules';
import { TRANSACTION_RUNNER, type TransactionRunner } from './ports/transaction-runner.port';
import { USER_REPOSITORY, type UserRepository } from './ports/user-repository.port';
import {
  DuplicateTopUpKeyError,
  WALLET_REPOSITORY,
  type WalletRepository,
} from './ports/wallet-repository.port';

@Injectable()
export class WalletService implements WalletPort {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly users: UserRepository,
    @Inject(WALLET_REPOSITORY)
    private readonly wallets: WalletRepository,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_PORT)
    private readonly audit: AuditPort,
  ) {}

  async getBalances(
    userId: string,
  ): Promise<{ available: Money; held: Money }> {
    const wallet = await this.wallets.findWalletByUserId(userId);
    if (!wallet) {
      throw new NotFoundError(`Wallet not found for user ${userId}`);
    }
    return this.balancesForWallet(wallet.walletId);
  }

  async hold(input: {
    userId: string;
    paymentId: string;
    amount: Money;
  }): Promise<void> {
    assertPositiveAmount(input.amount);

    await this.transactions.run(async () => {
      const wallet = await this.wallets.lockWalletByUserId(input.userId);
      if (!wallet) {
        throw new NotFoundError(`Wallet not found for user ${input.userId}`);
      }

      const existing = await this.wallets.findLedgerEntryByPayment(
        input.paymentId,
        'HOLD',
      );
      if (existing) {
        if (
          existing.walletId !== wallet.walletId ||
          !Money.of(existing.amount).equals(input.amount)
        ) {
          throw new IdempotencyConflictError(
            `A different hold already exists for payment ${input.paymentId}`,
          );
        }
        return;
      }

      const balances = await this.balancesForWallet(wallet.walletId);
      assertSufficientAvailable(balances.available, input.amount);

      const entry = await this.wallets.appendLedgerEntry({
        walletId: wallet.walletId,
        paymentId: input.paymentId,
        type: 'HOLD',
        amount: input.amount.toString(),
      });

      await this.audit.record({
        actor: wallet.userId,
        action: 'HOLD_FUNDS',
        entityType: 'Payment',
        entityId: input.paymentId,
        reason: 'Funds held for payment',
        details: {
          ledgerEntryId: entry.ledgerEntryId,
          ledgerType: 'HOLD',
        },
      });
    });
  }

  async releaseHold(paymentId: string): Promise<void> {
    await this.transactions.run(async () => {
      const hold = await this.wallets.findLedgerEntryByPayment(
        paymentId,
        'HOLD',
      );
      if (!hold) {
        throw new NotFoundError(`No hold found for payment ${paymentId}`);
      }

      const wallet = await this.wallets.lockWalletByWalletId(hold.walletId);
      if (!wallet) {
        throw new NotFoundError(`Wallet not found for payment ${paymentId}`);
      }

      const existingRelease = await this.wallets.findLedgerEntryByPayment(
        paymentId,
        'HOLD_RELEASE',
      );
      if (existingRelease) {
        return;
      }

      const charge = await this.wallets.findLedgerEntryByPayment(
        paymentId,
        'CHARGE',
      );
      if (charge) {
        throw new InvalidTransitionError(
          `Payment ${paymentId} has already been charged`,
        );
      }

      const amount = Money.of(hold.amount).toString();
      const entry = await this.wallets.appendLedgerEntry({
        walletId: hold.walletId,
        paymentId,
        type: 'HOLD_RELEASE',
        amount,
      });

      await this.audit.record({
        actor: wallet.userId,
        action: 'RELEASE_HOLD',
        entityType: 'Payment',
        entityId: paymentId,
        reason: 'Held funds released back to available balance',
        details: {
          ledgerEntryId: entry.ledgerEntryId,
          ledgerType: 'HOLD_RELEASE',
        },
      });
    });
  }

  async charge(paymentId: string): Promise<void> {
    await this.transactions.run(async () => {
      const hold = await this.wallets.findLedgerEntryByPayment(
        paymentId,
        'HOLD',
      );
      if (!hold) {
        throw new NotFoundError(`No hold found for payment ${paymentId}`);
      }

      const wallet = await this.wallets.lockWalletByWalletId(hold.walletId);
      if (!wallet) {
        throw new NotFoundError(`Wallet not found for payment ${paymentId}`);
      }

      const existingCharge = await this.wallets.findLedgerEntryByPayment(
        paymentId,
        'CHARGE',
      );
      if (existingCharge) {
        return;
      }

      const release = await this.wallets.findLedgerEntryByPayment(
        paymentId,
        'HOLD_RELEASE',
      );
      if (release) {
        throw new InvalidTransitionError(
          `Payment ${paymentId} hold has been released`,
        );
      }

      const amount = Money.of(hold.amount).toString();
      const entry = await this.wallets.appendLedgerEntry({
        walletId: hold.walletId,
        paymentId,
        type: 'CHARGE',
        amount,
      });

      await this.audit.record({
        actor: wallet.userId,
        action: 'CHARGE_PAYMENT',
        entityType: 'Payment',
        entityId: paymentId,
        reason: 'Held funds charged for completed payment',
        details: {
          ledgerEntryId: entry.ledgerEntryId,
          ledgerType: 'CHARGE',
        },
      });
    });
  }

  async creditFeeIncome(paymentId: string, amount: Money): Promise<void> {
    assertNonNegativeAmount(amount);

    await this.transactions.run(async () => {
      const systemUser = await this.users.findSystemUser();
      if (!systemUser) {
        throw new NotFoundError('System wallet owner not found');
      }
      const systemWallet = await this.wallets.lockWalletByUserId(
        systemUser.userId,
      );
      if (!systemWallet) {
        throw new NotFoundError('System wallet not found');
      }

      const existing = await this.wallets.findLedgerEntryByPayment(
        paymentId,
        'FEE_INCOME',
      );
      if (existing) {
        if (!Money.of(existing.amount).equals(amount)) {
          throw new IdempotencyConflictError(
            `A different fee income entry already exists for payment ${paymentId}`,
          );
        }
        return;
      }

      const entry = await this.wallets.appendLedgerEntry({
        walletId: systemWallet.walletId,
        paymentId,
        type: 'FEE_INCOME',
        amount: amount.toString(),
      });

      await this.audit.record({
        actor: systemUser.userId,
        action: 'CREDIT_FEE_INCOME',
        entityType: 'Payment',
        entityId: paymentId,
        reason: 'Service fee income credited to system wallet',
        details: {
          ledgerEntryId: entry.ledgerEntryId,
          ledgerType: 'FEE_INCOME',
        },
      });
    });
  }

  async creditCommission(input: {
    agentUserId: string;
    paymentId: string;
    amount: Money;
  }): Promise<void> {
    assertNonNegativeAmount(input.amount);

    await this.transactions.run(async () => {
      const agent = await this.users.findById(input.agentUserId);
      if (!agent) {
        throw new NotFoundError(`Agent ${input.agentUserId} not found`);
      }
      if (agent.role !== 'AGENT') {
        throw new ForbiddenError('Commission can only be credited to an agent');
      }

      const wallet = await this.wallets.lockWalletByUserId(input.agentUserId);
      if (!wallet) {
        throw new NotFoundError(`Wallet not found for agent ${input.agentUserId}`);
      }

      const existing = await this.wallets.findLedgerEntryByPayment(
        input.paymentId,
        'COMMISSION',
      );
      if (existing) {
        if (
          existing.walletId !== wallet.walletId ||
          !Money.of(existing.amount).equals(input.amount)
        ) {
          throw new IdempotencyConflictError(
            `A different commission already exists for payment ${input.paymentId}`,
          );
        }
        return;
      }

      const entry = await this.wallets.appendLedgerEntry({
        walletId: wallet.walletId,
        paymentId: input.paymentId,
        type: 'COMMISSION',
        amount: input.amount.toString(),
      });

      await this.audit.record({
        actor: input.agentUserId,
        action: 'CREDIT_COMMISSION',
        entityType: 'Payment',
        entityId: input.paymentId,
        reason: 'Agent commission credited',
        details: {
          ledgerEntryId: entry.ledgerEntryId,
          ledgerType: 'COMMISSION',
        },
      });
    });
  }

  async refund(input: {
    paymentId: string;
    amount: Money;
    approvedBy: string;
    reason: string;
  }): Promise<void> {
    assertPositiveAmount(input.amount);
    const reason = input.reason?.trim();
    if (!reason) {
      throw new BusinessRuleError(
        'REFUND_REASON',
        'Refund reason is required',
      );
    }

    await this.transactions.run(async () => {
      const approver = await this.users.findById(input.approvedBy);
      if (!approver) {
        throw new ForbiddenError('Refund approver not found');
      }
      if (approver.role !== 'SUPPORT' && approver.role !== 'ADMIN') {
        throw new ForbiddenError(
          'Only support or admin users can approve refunds',
        );
      }

      const paymentEntry =
        (await this.wallets.findLedgerEntryByPayment(input.paymentId, 'CHARGE')) ??
        (await this.wallets.findLedgerEntryByPayment(input.paymentId, 'HOLD'));
      if (!paymentEntry) {
        throw new NotFoundError(
          `No payment entries found for payment ${input.paymentId}`,
        );
      }

      const wallet = await this.wallets.lockWalletByWalletId(
        paymentEntry.walletId,
      );
      if (!wallet) {
        throw new NotFoundError(`Wallet not found for payment ${input.paymentId}`);
      }

      const existing = await this.wallets.findLedgerEntryByPayment(
        input.paymentId,
        'REFUND',
      );
      if (existing) {
        if (!Money.of(existing.amount).equals(input.amount)) {
          throw new IdempotencyConflictError(
            `A different refund already exists for payment ${input.paymentId}`,
          );
        }
        return;
      }

      const entry = await this.wallets.appendLedgerEntry({
        walletId: wallet.walletId,
        paymentId: input.paymentId,
        type: 'REFUND',
        amount: input.amount.toString(),
      });

      await this.audit.record({
        actor: input.approvedBy,
        action: 'REFUND_PAYMENT',
        entityType: 'Payment',
        entityId: input.paymentId,
        reason,
        details: {
          ledgerEntryId: entry.ledgerEntryId,
          ledgerType: 'REFUND',
        },
      });
    });
  }

  async topUp(input: {
    userId: string;
    amount: Money;
    source: 'CARD' | 'AGENT_CASH';
    actorId: string;
    idempotencyKey: string;
  }): Promise<void> {
    assertPositiveAmount(input.amount);
    if (input.source !== 'CARD' && input.source !== 'AGENT_CASH') {
      throw new BusinessRuleError(
        'TOP_UP_SOURCE',
        'Top-up source must be CARD or AGENT_CASH',
      );
    }
    const idempotencyKey = assertValidIdempotencyKey(input.idempotencyKey);
    await this.runTopUpWithRetry({ ...input, idempotencyKey });
  }

  private async runTopUpWithRetry(input: {
    userId: string;
    amount: Money;
    source: 'CARD' | 'AGENT_CASH';
    actorId: string;
    idempotencyKey: string;
  }): Promise<void> {
    try {
      await this.performTopUp(input);
    } catch (error: unknown) {
      if (!(error instanceof DuplicateTopUpKeyError)) {
        throw error;
      }
      await this.performTopUp(input);
    }
  }

  private async performTopUp(input: {
    userId: string;
    amount: Money;
    source: 'CARD' | 'AGENT_CASH';
    actorId: string;
    idempotencyKey: string;
  }): Promise<void> {
    await this.transactions.run(async () => {
      const target = await this.users.findById(input.userId);
      if (!target) {
        throw new NotFoundError(`User ${input.userId} not found`);
      }
      if (target.role !== 'CUSTOMER') {
        throw new ForbiddenError('Only customers can receive wallet top-ups');
      }

      const actor = await this.users.findById(input.actorId);
      if (!actor) {
        throw new ForbiddenError('Top-up actor not found');
      }

      if (input.source === 'CARD') {
        if (actor.userId !== input.userId || actor.role !== 'CUSTOMER') {
          throw new ForbiddenError(
            'Customers can only top up their own wallet by simulated card',
          );
        }
      } else if (actor.role !== 'AGENT') {
        throw new ForbiddenError('Only agents can record cash top-ups');
      }

      const wallet = await this.wallets.lockWalletByUserId(target.userId);
      if (!wallet) {
        throw new NotFoundError(`Wallet not found for user ${target.userId}`);
      }

      const existing = await this.wallets.findTopUpByIdempotencyKey(
        wallet.walletId,
        input.idempotencyKey,
      );
      if (existing) {
        if (!Money.of(existing.amount).equals(input.amount)) {
          throw new IdempotencyConflictError(
            `Top-up key ${input.idempotencyKey} was already used with a different amount`,
          );
        }
        return;
      }

      const entry = await this.wallets.appendLedgerEntry({
        walletId: wallet.walletId,
        paymentId: null,
        type: 'TOP_UP',
        amount: input.amount.toString(),
        idempotencyKey: input.idempotencyKey,
      });

      await this.audit.record({
        actor: actor.userId,
        action: 'TOP_UP_WALLET',
        entityType: 'Wallet',
        entityId: wallet.walletId,
        reason:
          input.source === 'CARD'
            ? 'Simulated card top-up'
            : 'Agent cash top-up',
        details: {
          ledgerEntryId: entry.ledgerEntryId,
          idempotencyKey: input.idempotencyKey,
        },
      });
    });
  }

  async getTransactionHistory(
    userId: string,
    options: { page: number; pageSize: number },
  ): Promise<{
    items: Awaited<ReturnType<WalletRepository['listLedgerEntriesPage']>>['items'];
    total: number;
  }> {
    const wallet = await this.wallets.findWalletByUserId(userId);
    if (!wallet) {
      throw new NotFoundError(`Wallet not found for user ${userId}`);
    }
    const skip = (options.page - 1) * options.pageSize;
    return this.wallets.listLedgerEntriesPage(
      wallet.walletId,
      skip,
      options.pageSize,
    );
  }

  private async balancesForWallet(
    walletId: string,
  ): Promise<{ available: Money; held: Money }> {
    const entries = await this.wallets.findLedgerEntriesByWallet(walletId);
    const positiveEntries = entries.filter(
      (entry) => !Money.of(entry.amount).equals(Money.zero()),
    );
    const balances = calculateWalletBalances(positiveEntries);
    return {
      available: Money.of(balances.availableBalance),
      held: Money.of(balances.heldBalance),
    };
  }
}

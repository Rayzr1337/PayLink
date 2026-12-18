import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { UserRecord } from '../application/ports/user-repository.port';
import { WalletService } from '../application/wallet.service';
import { PaymentDeclinedError } from '../domain/errors/payment-declined.error';
import {
  assertValidIdempotencyKey,
  parseAmountInput,
} from '../domain/wallet/wallet-rules';
import { AuthGuard } from './auth/auth.guard';
import { CurrentUser } from './auth/current-user.decorator';
import { parsePagination } from './pagination';
import { asRecord } from './request-body';

@Controller('wallet')
@UseGuards(AuthGuard)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get()
  async getWallet(@CurrentUser() user: UserRecord) {
    return this.balancesResponse(user.userId);
  }

  @Get('transactions')
  async getTransactions(
    @CurrentUser() user: UserRecord,
    @Query() query: Record<string, unknown>,
  ) {
    const { page, pageSize } = parsePagination(query ?? {});
    const result = await this.wallet.getTransactionHistory(user.userId, {
      page,
      pageSize,
    });

    return {
      items: result.items.map((entry) => ({
        ledgerEntryId: entry.ledgerEntryId,
        type: entry.type,
        amount: entry.amount,
        paymentId: entry.paymentId,
        createdAtUtc: entry.createdAtUtc.toISOString(),
      })),
      page,
      pageSize,
      total: result.total,
      totalPages: result.total === 0 ? 0 : Math.ceil(result.total / pageSize),
    };
  }

  @Post('top-up')
  @HttpCode(200)
  async topUp(
    @CurrentUser() user: UserRecord,
    @Headers('idempotency-key') idempotencyKeyHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const idempotencyKey = assertValidIdempotencyKey(idempotencyKeyHeader);
    const data = asRecord(body);
    const amount = parseAmountInput(data.amount);
    if (data.simulateDecline === true) {
      throw new PaymentDeclinedError();
    }

    await this.wallet.topUp({
      userId: user.userId,
      amount,
      source: 'CARD',
      actorId: user.userId,
      idempotencyKey,
    });
    return this.balancesResponse(user.userId);
  }

  private async balancesResponse(userId: string) {
    const balances = await this.wallet.getBalances(userId);
    return {
      availableBalance: balances.available.toString(),
      heldBalance: balances.held.toString(),
    };
  }

}

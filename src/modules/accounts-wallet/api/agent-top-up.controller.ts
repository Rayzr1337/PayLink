import {
  Body,
  Controller,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { UserRecord } from '../application/ports/user-repository.port';
import { WalletService } from '../application/wallet.service';
import { InvalidInputError } from '../domain/errors/invalid-input.error';
import { assertValidUserId } from '../domain/user/user-validation';
import { parseAmountInput } from '../domain/wallet/wallet-rules';
import { AuthGuard } from './auth/auth.guard';
import { CurrentUser } from './auth/current-user.decorator';
import { RolesGuard } from './auth/roles.guard';
import { Roles } from './auth/roles.decorator';

@Controller('agents')
@UseGuards(AuthGuard, RolesGuard)
@Roles('AGENT')
export class AgentTopUpController {
  constructor(private readonly wallet: WalletService) {}

  @Post('top-up')
  @HttpCode(200)
  async topUp(
    @CurrentUser() agent: UserRecord,
    @Body() body: unknown,
  ) {
    const data =
      body !== null && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const targetValue = data.customerId ?? data.userId;
    if (typeof targetValue !== 'string') {
      throw new InvalidInputError('customerId is required');
    }
    assertValidUserId(targetValue);
    const amount = parseAmountInput(data.amount);

    await this.wallet.topUp({
      userId: targetValue,
      amount,
      source: 'AGENT_CASH',
      actorId: agent.userId,
    });

    const balances = await this.wallet.getBalances(targetValue);
    return {
      customerId: targetValue,
      availableBalance: balances.available.toString(),
      heldBalance: balances.held.toString(),
    };
  }
}

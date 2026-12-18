import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { SupportAccountService } from '../application/support-account.service';
import { AccountSupportExceptionFilter } from './account-support-exception.filter';
import { requireSupportReason } from './account-support.dto';
import { SupportOrAdminRoleGuard } from './support-or-admin-role.guard';

@Controller('support/accounts')
@UseGuards(SupportOrAdminRoleGuard)
@UseFilters(AccountSupportExceptionFilter)
export class AccountSupportController {
  constructor(
    private readonly supportAccountService: SupportAccountService,
  ) {}

  @Post(':id/block')
  @HttpCode(HttpStatus.OK)
  async block(
    @Param('id') id: string,
    @Headers('x-user-id') actorId: string,
    @Body() body: unknown,
  ): Promise<{ userId: string; blocked: true }> {
    const reason = requireSupportReason(body);
    await this.supportAccountService.blockAccount(actorId, id, reason);
    return { userId: id, blocked: true };
  }

  @Post(':id/unblock')
  @HttpCode(HttpStatus.OK)
  async unblock(
    @Param('id') id: string,
    @Headers('x-user-id') actorId: string,
    @Body() body: unknown,
  ): Promise<{ userId: string; blocked: false }> {
    const reason = requireSupportReason(body);
    await this.supportAccountService.unblockAccount(actorId, id, reason);
    return { userId: id, blocked: false };
  }
}

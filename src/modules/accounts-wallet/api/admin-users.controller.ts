import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { UserRecord } from '../application/ports/user-repository.port';
import { UserService } from '../application/user.service';
import { AuthGuard } from './auth/auth.guard';
import { CurrentUser } from './auth/current-user.decorator';
import { RolesGuard } from './auth/roles.guard';
import { Roles } from './auth/roles.decorator';

@Controller('admin/users')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminUsersController {
  constructor(private readonly users: UserService) {}

  @Post(':id/verify')
  @HttpCode(200)
  async verify(
    @CurrentUser() admin: UserRecord,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const reason =
      body !== null && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).reason
        : undefined;
    const updated = await this.users.verifyCustomer(admin.userId, id, reason);
    return {
      userId: updated.userId,
      fullName: updated.name,
      phone: updated.phone,
      email: updated.email,
      role: updated.role,
      verificationLevel: updated.verificationLevel,
    };
  }
}

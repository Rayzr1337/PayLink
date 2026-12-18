import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_PORT, type AuditPort } from '../../../shared/ports';
import {
  ACCOUNT_STATUS_PORT,
  type AccountStatusPort,
} from './account-status.port';

@Injectable()
export class SupportAccountService {
  constructor(
    @Inject(ACCOUNT_STATUS_PORT)
    private readonly accountStatusPort: AccountStatusPort,
    @Inject(AUDIT_PORT)
    private readonly auditPort: AuditPort,
  ) {}

  async blockAccount(
    actorId: string,
    userId: string,
    reason: string,
  ): Promise<void> {
    await this.accountStatusPort.blockAccount({
      userId,
      until: null,
      reason,
      actorId,
    });
    await this.auditPort.record({
      actor: actorId,
      action: 'SUPPORT_BLOCK_ACCOUNT',
      entityType: 'User',
      entityId: userId,
      reason,
    });
  }

  async unblockAccount(
    actorId: string,
    userId: string,
    reason: string,
  ): Promise<void> {
    await this.accountStatusPort.unblockAccount({
      userId,
      reason,
      actorId,
    });
    await this.auditPort.record({
      actor: actorId,
      action: 'SUPPORT_UNBLOCK_ACCOUNT',
      entityType: 'User',
      entityId: userId,
      reason,
    });
  }
}

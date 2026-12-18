import { Injectable } from '@nestjs/common';
import {
  type AccountStatus,
  type AccountStatusPort,
} from '../application/account-status.port';

// TEMPORARY stopgap, state is lost on restart and is not shared with the worker.
// Replace it with the accounts-wallet implementation when that exists.
@Injectable()
export class InMemoryAccountStatus implements AccountStatusPort {
  private readonly accounts = new Map<string, AccountStatus>();

  async getAccountStatus(userId: string): Promise<AccountStatus> {
    const current = this.accounts.get(userId);
    if (!current) {
      return {
        verificationLevel: 'BASIC',
        blockedUntil: null,
        blockedBySupport: false,
      };
    }

    return {
      ...current,
      blockedUntil:
        current.blockedUntil === null
          ? null
          : new Date(current.blockedUntil.getTime()),
    };
  }

  async blockAccount(input: {
    userId: string;
    until: Date | null;
    reason: string;
    actorId: string;
  }): Promise<void> {
    const current = await this.getAccountStatus(input.userId);
    this.accounts.set(input.userId, {
      ...current,
      blockedUntil: input.until ? new Date(input.until.getTime()) : null,
      blockedBySupport:
        input.until === null ? true : current.blockedBySupport,
    });
  }

  async unblockAccount(input: {
    userId: string;
    reason: string;
    actorId: string;
  }): Promise<void> {
    const current = await this.getAccountStatus(input.userId);
    this.accounts.set(input.userId, {
      ...current,
      blockedUntil: null,
      blockedBySupport: false,
    });
  }
}

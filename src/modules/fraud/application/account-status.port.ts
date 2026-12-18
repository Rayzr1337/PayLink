export interface AccountStatus {
  readonly verificationLevel: 'BASIC' | 'VERIFIED';
  readonly blockedUntil: Date | null;
  readonly blockedBySupport: boolean;
}

export interface AccountStatusPort {
  getAccountStatus(userId: string): Promise<AccountStatus>;
  blockAccount(input: {
    userId: string;
    until: Date | null;
    reason: string;
    actorId: string;
  }): Promise<void>;
  unblockAccount(input: {
    userId: string;
    reason: string;
    actorId: string;
  }): Promise<void>;
}

export const ACCOUNT_STATUS_PORT = Symbol('ACCOUNT_STATUS_PORT');

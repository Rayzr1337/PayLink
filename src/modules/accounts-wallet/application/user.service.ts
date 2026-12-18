import { Inject, Injectable } from '@nestjs/common';
import {
  ForbiddenError,
  NotFoundError,
} from '../../../shared/errors';
import { AUDIT_PORT, type AuditPort } from '../../../shared/ports';
import {
  assertValidUserId,
  normalizeCustomerRegistration,
  normalizeVerificationReason,
} from '../domain/user/user-validation';
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from './ports/transaction-runner.port';
import {
  USER_REPOSITORY,
  type UserRecord,
  type UserRepository,
} from './ports/user-repository.port';

export interface RegisterCustomerInput {
  fullName?: unknown;
  phone?: unknown;
  email?: unknown;
}

export interface RegisteredCustomer {
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  role: string;
  verificationLevel: string;
  walletId: string;
}

@Injectable()
export class UserService {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly users: UserRepository,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_PORT)
    private readonly audit: AuditPort,
  ) {}

  async register(input: RegisterCustomerInput): Promise<RegisteredCustomer> {
    const registration = normalizeCustomerRegistration(input);

    const created = await this.transactions.run(() =>
      this.users.createCustomer(registration),
    );

    return {
      userId: created.user.userId,
      fullName: created.user.name,
      phone: created.user.phone,
      email: created.user.email,
      role: created.user.role,
      verificationLevel: created.user.verificationLevel,
      walletId: created.walletId,
    };
  }

  async verifyCustomer(
    adminId: string,
    targetUserId: string,
    reasonInput?: unknown,
  ): Promise<UserRecord> {
    assertValidUserId(targetUserId);
    const reason = normalizeVerificationReason(reasonInput);

    return this.transactions.run(async () => {
      const admin = await this.users.findById(adminId);
      if (!admin) {
        throw new ForbiddenError('Admin user not found');
      }
      if (admin.role !== 'ADMIN') {
        throw new ForbiddenError('Only admins can verify customers');
      }

      const target = await this.users.findById(targetUserId);
      if (!target) {
        throw new NotFoundError(`User ${targetUserId} not found`);
      }
      if (target.role !== 'CUSTOMER') {
        throw new ForbiddenError('Only customer accounts can be verified');
      }

      const updated = await this.users.updateVerificationLevel(
        target.userId,
        'VERIFIED',
      );

      await this.audit.record({
        actor: admin.userId,
        action: 'VERIFY_CUSTOMER',
        entityType: 'USER',
        entityId: target.userId,
        reason,
        details: {
          previousLevel: target.verificationLevel,
          newLevel: 'VERIFIED',
        },
      });

      return updated;
    });
  }
}

import { Inject, Injectable } from '@nestjs/common';
import {
  ForbiddenError,
  NotFoundError,
} from '../../../shared/errors';
import { AUDIT_PORT, type AuditPort } from '../../../shared/ports';
import { InvalidInputError } from '../domain/errors/invalid-input.error';
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from './ports/transaction-runner.port';
import {
  USER_REPOSITORY,
  type UserRecord,
  type UserRepository,
} from './ports/user-repository.port';

const PHONE_PATTERN = /^\+?\d{7,15}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const fullName = this.requireString(input.fullName, 'fullName');
    const phone = this.requireString(input.phone, 'phone');
    if (!PHONE_PATTERN.test(phone)) {
      throw new InvalidInputError('Phone number format is invalid');
    }

    let email: string | null = null;
    if (input.email !== undefined && input.email !== null && input.email !== '') {
      if (typeof input.email !== 'string') {
        throw new InvalidInputError('Email must be a string');
      }
      email = input.email.trim();
      if (!EMAIL_PATTERN.test(email)) {
        throw new InvalidInputError('Email format is invalid');
      }
    }

    const created = await this.transactions.run(() =>
      this.users.createCustomer({ fullName, phone, email }),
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
    if (!UUID_PATTERN.test(targetUserId)) {
      throw new InvalidInputError('User id must be a valid UUID');
    }

    let reason = 'Customer verified by admin';
    if (reasonInput !== undefined && reasonInput !== null) {
      if (typeof reasonInput !== 'string') {
        throw new InvalidInputError('Reason must be a string');
      }
      if (reasonInput.trim().length > 0) {
        reason = reasonInput.trim();
      }
    }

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

  private requireString(value: unknown, field: string): string {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new InvalidInputError(`${field} is required`);
    }
    return value.trim();
  }
}

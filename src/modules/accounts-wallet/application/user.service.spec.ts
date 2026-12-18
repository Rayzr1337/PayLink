import type { AuditPort } from '../../../shared/ports';
import { UserService } from './user.service';
import type {
  UserRecord,
  UserRepository,
} from './ports/user-repository.port';
import type { TransactionRunner } from './ports/transaction-runner.port';

const customer: UserRecord = {
  userId: '11111111-1111-4111-8111-111111111111',
  name: 'Customer',
  phone: '01000000001',
  email: null,
  role: 'CUSTOMER',
  verificationLevel: 'BASIC',
};

const admin: UserRecord = {
  userId: '22222222-2222-4222-8222-222222222222',
  name: 'Admin',
  phone: '01000000002',
  email: null,
  role: 'ADMIN',
  verificationLevel: 'VERIFIED',
};

function createRepository(users: UserRecord[] = []): UserRepository {
  return {
    findById: async (userId) =>
      users.find((user) => user.userId === userId) ?? null,
    findByPhone: async (phone) =>
      users.find((user) => user.phone === phone) ?? null,
    findSystemUser: async () => null,
    createCustomer: async (input) => ({
      user: {
        userId: '33333333-3333-4333-8333-333333333333',
        name: input.fullName,
        phone: input.phone,
        email: input.email ?? null,
        role: 'CUSTOMER',
        verificationLevel: 'BASIC',
      },
      walletId: '44444444-4444-4444-8444-444444444444',
    }),
    updateVerificationLevel: async (userId, level) => {
      const found = users.find((user) => user.userId === userId);
      if (!found) {
        throw new Error('not found');
      }
      return { ...found, verificationLevel: level };
    },
  };
}

const runner: TransactionRunner = {
  run: (fn) => fn(),
};

describe('UserService', () => {
  it('registers a trimmed customer with a wallet', async () => {
    const service = new UserService(createRepository(), runner, {
      record: jest.fn(),
    });

    const result = await service.register({
      fullName: '  New Customer  ',
      phone: ' 01012345678 ',
      email: ' new@example.com ',
    });

    expect(result).toMatchObject({
      fullName: 'New Customer',
      phone: '01012345678',
      email: 'new@example.com',
      role: 'CUSTOMER',
      verificationLevel: 'BASIC',
    });
    expect(result.walletId).toBeTruthy();
  });

  it.each([
    [{ phone: '01012345678' }],
    [{ fullName: ' ', phone: '01012345678' }],
    [{ fullName: 'Name' }],
    [{ fullName: 'Name', phone: 'bad' }],
    [{ fullName: 'Name', phone: '01012345678', email: 'bad' }],
  ])('rejects invalid registration input %#', async (input) => {
    const service = new UserService(createRepository(), runner, {
      record: jest.fn(),
    });

    await expect(service.register(input)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  it('verifies a customer as admin and records audit', async () => {
    const record = jest.fn().mockResolvedValue(undefined);
    const audit: AuditPort = { record };
    const service = new UserService(
      createRepository([admin, customer]),
      runner,
      audit,
    );

    const updated = await service.verifyCustomer(
      admin.userId,
      customer.userId,
      ' Documents checked ',
    );

    expect(updated.verificationLevel).toBe('VERIFIED');
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: admin.userId,
        action: 'VERIFY_CUSTOMER',
        entityType: 'USER',
        entityId: customer.userId,
        reason: 'Documents checked',
      }),
    );
  });

  it('forbids non-admin verification and malformed ids', async () => {
    const service = new UserService(
      createRepository([admin, customer]),
      runner,
      { record: jest.fn() },
    );

    await expect(
      service.verifyCustomer(customer.userId, admin.userId),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      service.verifyCustomer(admin.userId, 'not-a-uuid'),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});

import { NotFoundError } from '../../../shared/errors';
import { PrismaService } from '../../../prisma/prisma.service';
import { PrismaAccountStatusPort } from './prisma-account-status.port';

describe('PrismaAccountStatusPort', () => {
  const userId = 'user-1';
  const temporaryBlock = new Date('2026-12-18T12:10:00.000Z');

  it('maps persistent verification and support-block state', async () => {
    const findUnique = jest.fn().mockResolvedValue({
      verificationLevel: 'VERIFIED',
      isBlocked: true,
      blockedUntilUtc: null,
    });
    const port = new PrismaAccountStatusPort({
      user: { findUnique },
    } as unknown as PrismaService);

    await expect(port.getAccountStatus(userId)).resolves.toEqual({
      verificationLevel: 'VERIFIED',
      blockedUntil: null,
      blockedBySupport: true,
    });
  });

  it('persists temporary and support blocks through the Accounts-owned user table', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const port = new PrismaAccountStatusPort({
      user: { updateMany },
    } as unknown as PrismaService);

    await port.blockAccount({
      userId,
      until: temporaryBlock,
      reason: 'velocity threshold',
      actorId: 'system',
    });
    await port.blockAccount({
      userId,
      until: null,
      reason: 'support review',
      actorId: 'support-1',
    });
    await port.unblockAccount({
      userId,
      reason: 'review complete',
      actorId: 'support-1',
    });

    expect(updateMany.mock.calls.map(([input]) => input)).toEqual([
      {
        where: { userId },
        data: { isBlocked: true, blockedUntilUtc: temporaryBlock },
      },
      {
        where: { userId },
        data: { isBlocked: true, blockedUntilUtc: null },
      },
      {
        where: { userId },
        data: { isBlocked: false, blockedUntilUtc: null },
      },
    ]);
  });

  it('reports missing users instead of fabricating a default account state', async () => {
    const port = new PrismaAccountStatusPort({
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService);

    await expect(port.getAccountStatus(userId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

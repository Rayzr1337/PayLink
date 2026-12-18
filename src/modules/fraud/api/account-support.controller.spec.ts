import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  AUDIT_PORT,
  type AuditPort,
} from '../../../shared/ports';
import { InMemoryAudit } from '../../../shared/testing/in-memory-audit';
import {
  ACCOUNT_STATUS_PORT,
  type AccountStatus,
  type AccountStatusPort,
} from '../application/account-status.port';
import { SupportAccountService } from '../application/support-account.service';
import { AccountSupportController } from './account-support.controller';
import { AccountSupportExceptionFilter } from './account-support-exception.filter';
import { SupportOrAdminRoleGuard } from './support-or-admin-role.guard';

class RecordingAccountStatus implements AccountStatusPort {
  readonly blockCalls: Array<{
    userId: string;
    until: Date | null;
    reason: string;
    actorId: string;
  }> = [];
  readonly unblockCalls: Array<{
    userId: string;
    reason: string;
    actorId: string;
  }> = [];

  async getAccountStatus(_userId: string): Promise<AccountStatus> {
    return {
      verificationLevel: 'BASIC',
      blockedUntil: null,
      blockedBySupport: false,
    };
  }

  async blockAccount(input: {
    userId: string;
    until: Date | null;
    reason: string;
    actorId: string;
  }): Promise<void> {
    this.blockCalls.push({ ...input });
  }

  async unblockAccount(input: {
    userId: string;
    reason: string;
    actorId: string;
  }): Promise<void> {
    this.unblockCalls.push({ ...input });
  }
}

describe('AccountSupportController', () => {
  const actorId = '00000000-0000-4000-8000-000000000003';
  const userId = '00000000-0000-4000-8000-000000000099';
  const reason = 'Suspicious account activity';

  let app: INestApplication<App>;
  let accountStatus: RecordingAccountStatus;
  let audit: AuditPort & { entries?: unknown[] };
  let auditEntries: Array<Record<string, unknown>>;

  async function createApp(overrideAudit?: AuditPort): Promise<void> {
    accountStatus = new RecordingAccountStatus();
    const inMemoryAudit = new InMemoryAudit();
    auditEntries = inMemoryAudit.entries;
    audit = overrideAudit ?? {
      record: async (entry) => {
        await inMemoryAudit.record(entry);
        auditEntries = inMemoryAudit.entries;
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [AccountSupportController],
      providers: [
        SupportAccountService,
        SupportOrAdminRoleGuard,
        AccountSupportExceptionFilter,
        { provide: ACCOUNT_STATUS_PORT, useValue: accountStatus },
        { provide: AUDIT_PORT, useValue: audit },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  }

  afterEach(async () => {
    await app.close();
  });

  it.each(['CUSTOMER', 'AGENT'])(
    'rejects %s role with 403 without calling port or audit',
    async (role) => {
      await createApp();

      await request(app.getHttpServer())
        .post(`/support/accounts/${userId}/block`)
        .set('x-user-id', actorId)
        .set('x-user-role', role)
        .send({ reason })
        .expect(403);

      expect(accountStatus.blockCalls).toHaveLength(0);
      expect(accountStatus.unblockCalls).toHaveLength(0);
      expect(auditEntries).toHaveLength(0);
    },
  );

  it('rejects missing role or user headers with 403', async () => {
    await createApp();

    await request(app.getHttpServer())
      .post(`/support/accounts/${userId}/unblock`)
      .send({ reason })
      .expect(403);

    expect(accountStatus.unblockCalls).toHaveLength(0);
    expect(auditEntries).toHaveLength(0);
  });

  it('rejects missing or blank reason with 422 without calling port or audit', async () => {
    await createApp();

    await request(app.getHttpServer())
      .post(`/support/accounts/${userId}/block`)
      .set('x-user-id', actorId)
      .set('x-user-role', 'SUPPORT')
      .send({})
      .expect(422);

    await request(app.getHttpServer())
      .post(`/support/accounts/${userId}/block`)
      .set('x-user-id', actorId)
      .set('x-user-role', 'SUPPORT')
      .send({ reason: '   ' })
      .expect(422);

    await request(app.getHttpServer())
      .post(`/support/accounts/${userId}/unblock`)
      .set('x-user-id', actorId)
      .set('x-user-role', 'ADMIN')
      .send({})
      .expect(422);

    await request(app.getHttpServer())
      .post(`/support/accounts/${userId}/unblock`)
      .set('x-user-id', actorId)
      .set('x-user-role', 'ADMIN')
      .send({ reason: '   ' })
      .expect(422);

    expect(accountStatus.blockCalls).toHaveLength(0);
    expect(accountStatus.unblockCalls).toHaveLength(0);
    expect(auditEntries).toHaveLength(0);
  });

  it('blocks an account for SUPPORT with until null, actor and reason, and writes an audit entry', async () => {
    await createApp();

    await request(app.getHttpServer())
      .post(`/support/accounts/${userId}/block`)
      .set('x-user-id', actorId)
      .set('x-user-role', 'SUPPORT')
      .send({ reason })
      .expect(200);

    expect(accountStatus.blockCalls).toEqual([
      { userId, until: null, reason, actorId },
    ]);
    expect(accountStatus.unblockCalls).toHaveLength(0);
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0]).toMatchObject({
      actor: actorId,
      action: 'SUPPORT_BLOCK_ACCOUNT',
      entityType: 'User',
      entityId: userId,
      reason,
    });
  });

  it('unblocks an account for ADMIN with actor and reason, and writes an audit entry', async () => {
    await createApp();

    await request(app.getHttpServer())
      .post(`/support/accounts/${userId}/unblock`)
      .set('x-user-id', actorId)
      .set('x-user-role', 'ADMIN')
      .send({ reason })
      .expect(200);

    expect(accountStatus.unblockCalls).toEqual([
      { userId, reason, actorId },
    ]);
    expect(accountStatus.blockCalls).toHaveLength(0);
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0]).toMatchObject({
      actor: actorId,
      action: 'SUPPORT_UNBLOCK_ACCOUNT',
      entityType: 'User',
      entityId: userId,
      reason,
    });
  });

  it('fails the operation when the audit write fails', async () => {
    await createApp({
      record: async () => {
        throw new Error('audit unavailable');
      },
    });

    await request(app.getHttpServer())
      .post(`/support/accounts/${userId}/block`)
      .set('x-user-id', actorId)
      .set('x-user-role', 'SUPPORT')
      .send({ reason })
      .expect(500);
  });
});

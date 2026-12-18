import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import {
  COMMISSION_PORT,
  LEDGER_QUERY_PORT,
  WALLET_PORT,
} from '../../shared/ports';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { TRANSACTION_RUNNER } from './application/ports/transaction-runner.port';
import { ACCOUNT_STATUS_PORT } from './application/ports/account-status.port';
import { USER_REPOSITORY } from './application/ports/user-repository.port';
import { WALLET_REPOSITORY } from './application/ports/wallet-repository.port';
import { UserService } from './application/user.service';
import { WalletService } from './application/wallet.service';
import { AdminUsersController } from './api/admin-users.controller';
import { AgentTopUpController } from './api/agent-top-up.controller';
import { AuthGuard } from './api/auth/auth.guard';
import { RolesGuard } from './api/auth/roles.guard';
import { DomainExceptionFilter } from './api/filters/domain-exception.filter';
import { UsersController } from './api/users.controller';
import { WalletController } from './api/wallet.controller';
import { PrismaTransactionRunner } from './infrastructure/prisma-transaction.runner';
import { PrismaUserRepository } from './infrastructure/prisma-user.repository';
import { PrismaWalletRepository } from './infrastructure/prisma-wallet.repository';
import { PrismaAccountStatusPort } from './infrastructure/prisma-account-status.port';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [
    UsersController,
    AdminUsersController,
    WalletController,
    AgentTopUpController,
  ],
  providers: [
    { provide: USER_REPOSITORY, useClass: PrismaUserRepository },
    { provide: WALLET_REPOSITORY, useClass: PrismaWalletRepository },
    {
      provide: ACCOUNT_STATUS_PORT,
      useClass: PrismaAccountStatusPort,
    },
    { provide: TRANSACTION_RUNNER, useClass: PrismaTransactionRunner },
    UserService,
    WalletService,
    { provide: WALLET_PORT, useExisting: WalletService },
    { provide: COMMISSION_PORT, useExisting: WalletService },
    { provide: LEDGER_QUERY_PORT, useExisting: WALLET_REPOSITORY },
    AuthGuard,
    RolesGuard,
    { provide: APP_FILTER, useClass: DomainExceptionFilter },
  ],
  exports: [
    WALLET_PORT,
    COMMISSION_PORT,
    LEDGER_QUERY_PORT,
    TRANSACTION_RUNNER,
    ACCOUNT_STATUS_PORT,
    USER_REPOSITORY,
    AuthGuard,
    RolesGuard,
    WalletService,
    UserService,
  ],
})
export class AccountsWalletModule {}

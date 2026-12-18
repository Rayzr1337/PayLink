import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { AccountsWalletModule } from './modules/accounts-wallet/accounts-wallet.module';
import { AuditModule } from './modules/audit/audit.module';

@Module({
  imports: [PrismaModule, AuditModule, AccountsWalletModule],
  controllers: [HealthController],
})
export class AppModule {}

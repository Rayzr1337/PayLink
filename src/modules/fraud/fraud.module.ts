import { Module } from '@nestjs/common';
import {
  BUSINESS_RULES,
  DEFAULT_BUSINESS_RULES,
} from '../../shared/config/business-rules';
import { FRAUD_PORT } from '../../shared/ports';
import { AuditModule } from '../audit/audit.module';
import { AccountsWalletModule } from '../accounts-wallet/accounts-wallet.module';
import { FeesModule } from '../fees/fees.module';
import { PaymentQueryModule } from '../payments/infrastructure/payment-query.module';
import { AccountSupportController } from './api/account-support.controller';
import { AccountSupportExceptionFilter } from './api/account-support-exception.filter';
import { SupportOrAdminRoleGuard } from './api/support-or-admin-role.guard';
import { FraudService } from './application/fraud.service';
import { SupportAccountService } from './application/support-account.service';

@Module({
  imports: [AccountsWalletModule, AuditModule, FeesModule, PaymentQueryModule],
  controllers: [AccountSupportController],
  providers: [
    FraudService,
    {
      provide: FRAUD_PORT,
      useExisting: FraudService,
    },
    SupportAccountService,
    SupportOrAdminRoleGuard,
    AccountSupportExceptionFilter,
    {
      provide: BUSINESS_RULES,
      useValue: DEFAULT_BUSINESS_RULES,
    },
  ],
  exports: [FRAUD_PORT],
})
export class FraudModule {}

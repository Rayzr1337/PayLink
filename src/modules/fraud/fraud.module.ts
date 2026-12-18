import { Module } from '@nestjs/common';
import {
  BUSINESS_RULES,
  DEFAULT_BUSINESS_RULES,
} from '../../shared/config/business-rules';
import {
  AUDIT_PORT,
  FEE_PORT,
  FRAUD_PORT,
  PAYMENT_QUERY_PORT,
} from '../../shared/ports';
import {
  FakeFee,
} from '../../shared/testing/fake-fee';
import {
  FakePaymentQuery,
} from '../../shared/testing/fake-payment-query';
import { InMemoryAudit } from '../../shared/testing/in-memory-audit';
import { AccountSupportController } from './api/account-support.controller';
import { AccountSupportExceptionFilter } from './api/account-support-exception.filter';
import { SupportOrAdminRoleGuard } from './api/support-or-admin-role.guard';
import { ACCOUNT_STATUS_PORT } from './application/account-status.port';
import { FraudService } from './application/fraud.service';
import { SupportAccountService } from './application/support-account.service';
import { InMemoryAccountStatus } from './infrastructure/in-memory-account-status';

@Module({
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
      provide: ACCOUNT_STATUS_PORT,
      useClass: InMemoryAccountStatus,
    },
    {
      provide: BUSINESS_RULES,
      useValue: DEFAULT_BUSINESS_RULES,
    },
    {
      provide: PAYMENT_QUERY_PORT,
      useFactory: () => new FakePaymentQuery(),
    },
    {
      provide: FEE_PORT,
      useFactory: () => new FakeFee(),
    },
    {
      provide: AUDIT_PORT,
      useFactory: () => new InMemoryAudit(),
    },
  ],
  exports: [FRAUD_PORT],
})
export class FraudModule {}

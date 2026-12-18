import { Module } from '@nestjs/common';
import {
  BUSINESS_RULES,
  DEFAULT_BUSINESS_RULES,
} from '../../shared/config/business-rules';
import { FEE_PORT } from '../../shared/ports';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AdminFeesController } from './api/admin-fees.controller';
import { AdminFeesService } from './api/admin-fees.service';
import { AdminRoleGuard } from './api/admin-role.guard';
import { FeesDomainExceptionFilter } from './api/fees-domain-exception.filter';
import { FEE_RULE_REPOSITORY } from './application/fee-rule.repository';
import { FeesService } from './application/fees.service';
import { PrismaFeeRuleRepository } from './infrastructure/prisma-fee-rule.repository';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [AdminFeesController],
  providers: [
    {
      provide: BUSINESS_RULES,
      useValue: DEFAULT_BUSINESS_RULES,
    },
    PrismaFeeRuleRepository,
    {
      provide: FEE_RULE_REPOSITORY,
      useExisting: PrismaFeeRuleRepository,
    },
    FeesService,
    {
      provide: FEE_PORT,
      useExisting: FeesService,
    },
    AdminFeesService,
    AdminRoleGuard,
    FeesDomainExceptionFilter,
  ],
  exports: [FEE_PORT, FeesService],
})
export class FeesModule {}

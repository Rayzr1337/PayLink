import { Module } from '@nestjs/common';
import { SystemClock } from '../../shared/clock';
import { AUDIT_PORT, AUDIT_QUERY_PORT, CLOCK_PORT } from '../../shared/ports';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuditQueryService } from './application/audit-query.service';
import { AuditService } from './application/audit.service';
import { AUDIT_REPOSITORY } from './application/ports/audit-repository.port';
import { PrismaAuditRepository } from './infrastructure/prisma-audit.repository';

@Module({
  imports: [PrismaModule],
  providers: [
    { provide: CLOCK_PORT, useClass: SystemClock },
    { provide: AUDIT_REPOSITORY, useClass: PrismaAuditRepository },
    AuditService,
    AuditQueryService,
    { provide: AUDIT_PORT, useExisting: AuditService },
    { provide: AUDIT_QUERY_PORT, useExisting: AuditQueryService },
  ],
  exports: [AUDIT_PORT, AUDIT_QUERY_PORT, AuditService, AuditQueryService],
})
export class AuditModule {}

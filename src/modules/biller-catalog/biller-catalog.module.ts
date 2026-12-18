import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { BILLER_LOOKUP_PORT, CATALOG_PORT } from '../../shared/ports';
import { BillerCatalogController } from './api/biller-catalog.controller';
import { BillerCatalogExceptionFilter } from './api/biller-catalog-exception.filter';
import { BILLER_CATALOG_REPOSITORY } from './application/biller-catalog.repository';
import { BillerCatalogService } from './application/biller-catalog.service';
import { PrismaBillerCatalogRepository } from './infrastructure/prisma-biller-catalog.repository';

@Module({
  imports: [PrismaModule],
  controllers: [BillerCatalogController],
  providers: [
    PrismaBillerCatalogRepository,
    {
      provide: BILLER_CATALOG_REPOSITORY,
      useExisting: PrismaBillerCatalogRepository,
    },
    BillerCatalogService,
    {
      provide: CATALOG_PORT,
      useExisting: BillerCatalogService,
    },
    {
      provide: BILLER_LOOKUP_PORT,
      useExisting: BillerCatalogService,
    },
    BillerCatalogExceptionFilter,
  ],
  exports: [CATALOG_PORT, BILLER_LOOKUP_PORT, BillerCatalogService],
})
export class BillerCatalogModule {}

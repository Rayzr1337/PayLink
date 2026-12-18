import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { BillerIntegrationModule } from './modules/biller-integration/biller-integration.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [PrismaModule, BillerIntegrationModule],
  controllers: [HealthController],
})
export class AppModule {}

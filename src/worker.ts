import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';

async function bootstrap(): Promise<void> {
  if (process.env.EVENT_BUS_DRIVER?.trim().toLowerCase() !== 'rabbitmq') {
    throw new Error('The worker requires EVENT_BUS_DRIVER=rabbitmq');
  }

  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  Logger.log('PayLink notification worker started', 'Worker');
}

void bootstrap().catch((error: unknown) => {
  const detail =
    error instanceof Error ? (error.stack ?? error.message) : String(error);
  Logger.error(`PayLink worker failed to start: ${detail}`, undefined, 'Worker');
  process.exitCode = 1;
});

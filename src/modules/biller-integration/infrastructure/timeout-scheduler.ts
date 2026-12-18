import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { SchedulerPort } from '../application/scheduler.port';

@Injectable()
export class TimeoutScheduler implements SchedulerPort, OnModuleDestroy {
  private readonly logger = new Logger(TimeoutScheduler.name);
  private readonly activeTimers = new Set<ReturnType<typeof setTimeout>>();

  schedule(delayMs: number, task: () => Promise<void>): void {
    const timer = setTimeout(() => {
      this.activeTimers.delete(timer);
      void task().catch((error: unknown) => {
        this.logger.error(
          `Scheduled task failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    }, delayMs);
    timer.unref();
    this.activeTimers.add(timer);
  }

  onModuleDestroy(): void {
    for (const timer of this.activeTimers) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
  }
}

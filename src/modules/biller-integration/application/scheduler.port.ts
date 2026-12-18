export interface SchedulerPort {
  schedule(delayMs: number, task: () => Promise<void>): void;
}

export const SCHEDULER_PORT = Symbol('SCHEDULER_PORT');

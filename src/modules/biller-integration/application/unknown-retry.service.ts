import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  BILLER_GATEWAY_PORT,
  PAYMENT_RESULT_PORT,
  type BillerGatewayPort,
  type PaymentResultPort,
  type StatusQueryOutcome,
} from '../../../shared';
import { DEFAULT_BUSINESS_RULES } from '../../../shared/config/business-rules';
import { QueryStatusCommand } from '../domain/query-status.command';
import { SCHEDULER_PORT, type SchedulerPort } from './scheduler.port';

@Injectable()
export class UnknownRetryService {
  private readonly logger = new Logger(UnknownRetryService.name);

  constructor(
    @Inject(BILLER_GATEWAY_PORT)
    private readonly billerGateway: BillerGatewayPort,
    @Optional()
    @Inject(PAYMENT_RESULT_PORT)
    private readonly paymentResult: PaymentResultPort | undefined,
    @Inject(SCHEDULER_PORT)
    private readonly scheduler: SchedulerPort,
  ) {}

  scheduleUnknownRetry(
    billerCode: string,
    reference: string,
    retryDelaysMinutes: readonly number[] = DEFAULT_BUSINESS_RULES.unknownRetryDelaysMinutes,
  ): void {
    const initialCommand = new QueryStatusCommand(
      billerCode,
      reference,
      1,
      retryDelaysMinutes,
    );
    this.enqueue(initialCommand);
  }

  private enqueue(command: QueryStatusCommand): void {
    this.scheduler.schedule(command.delayMs, async () => {
      await this.execute(command);
    });
  }

  async execute(command: QueryStatusCommand): Promise<void> {
    let outcome: StatusQueryOutcome;
    try {
      ({ outcome } = await this.billerGateway.queryStatus({
        billerCode: command.billerCode,
        reference: command.reference,
      }));
    } catch (error) {
      this.logger.warn(
        `Status query for ${command.reference} failed on attempt ${command.attemptNumber}: ${
          error instanceof Error ? error.message : String(error)
        }; treating as PENDING`,
      );
      outcome = 'PENDING';
    }

    if (outcome === 'CONFIRMED') {
      await this.applyResult({
        reference: command.reference,
        outcome: 'CONFIRMED',
        source: 'RETRY',
      });
      return;
    }

    if (outcome === 'REFUSED') {
      await this.applyResult({
        reference: command.reference,
        outcome: 'REFUSED',
        source: 'RETRY',
        reason: `Biller reported REFUSED on status retry #${command.attemptNumber}`,
      });
      return;
    }

    const next = command.nextAttempt();
    if (next) {
      this.enqueue(next);
    }
  }

  private async applyResult(
    input: Parameters<PaymentResultPort['applyBillerResult']>[0],
  ): Promise<void> {
    if (!this.paymentResult) {
      this.logger.warn(
        `PAYMENT_RESULT_PORT not wired yet; skipping applyBillerResult for ${input.reference}`,
      );
      return;
    }
    await this.paymentResult.applyBillerResult(input);
  }
}

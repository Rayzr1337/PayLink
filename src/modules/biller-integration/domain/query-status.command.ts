import { DEFAULT_BUSINESS_RULES } from '../../../shared/config/business-rules';

export class QueryStatusCommand {
  constructor(
    readonly billerCode: string,
    readonly reference: string,
    readonly attemptNumber = 1,
    readonly retryDelaysMinutes: readonly number[] = DEFAULT_BUSINESS_RULES.unknownRetryDelaysMinutes,
  ) {}

  get delayMs(): number {
    const minutes =
      this.retryDelaysMinutes[this.attemptNumber - 1] ??
      this.retryDelaysMinutes[this.retryDelaysMinutes.length - 1] ??
      1;
    return minutes * 60_000;
  }

  nextAttempt(): QueryStatusCommand | null {
    if (this.attemptNumber >= this.retryDelaysMinutes.length) {
      return null;
    }
    return new QueryStatusCommand(
      this.billerCode,
      this.reference,
      this.attemptNumber + 1,
      this.retryDelaysMinutes,
    );
  }
}

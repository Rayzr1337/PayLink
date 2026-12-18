import { DEFAULT_BUSINESS_RULES } from '../../../shared/config/business-rules';

export class QueryStatusCommand {
  constructor(
    readonly billerCode: string,
    readonly reference: string,
    readonly attemptNumber = 1,
    readonly retryDelaysMinutes: readonly number[] = DEFAULT_BUSINESS_RULES.unknownRetryDelaysMinutes,
  ) {}

  get delayMs(): number {
    const index = Math.min(
      Math.max(0, this.attemptNumber - 1),
      Math.max(0, this.retryDelaysMinutes.length - 1),
    );
    const minutes = this.retryDelaysMinutes[index] ?? 1;
    return minutes * 60_000;
  }

  hasNextAttempt(): boolean {
    return this.attemptNumber < this.retryDelaysMinutes.length;
  }

  nextAttempt(): QueryStatusCommand | null {
    if (!this.hasNextAttempt()) {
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

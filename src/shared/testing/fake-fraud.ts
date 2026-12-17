import type { FraudPort } from '../ports';

export type FraudCheckInput = Parameters<FraudPort['check']>[0];
export type FraudCheckResult = Awaited<ReturnType<FraudPort['check']>>;

export class FakeFraud implements FraudPort {
  private readonly scheduledResults: FraudCheckResult[] = [];
  private readonly callLog: FraudCheckInput[] = [];

  constructor(
    private readonly defaultResult: FraudCheckResult = { passed: true },
  ) {}

  next(result: FraudCheckResult): void {
    this.scheduledResults.push(result);
  }

  async check(input: FraudCheckInput): Promise<FraudCheckResult> {
    this.callLog.push({ ...input });
    return this.scheduledResults.shift() ?? this.defaultResult;
  }

  get calls(): FraudCheckInput[] {
    return this.callLog.map((call) => ({ ...call }));
  }
}

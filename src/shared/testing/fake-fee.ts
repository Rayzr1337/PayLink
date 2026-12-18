import { DEFAULT_BUSINESS_RULES } from '../config/business-rules';
import { Money } from '../money';
import type { FeePort } from '../ports';

export type FeeCalculationInput = Parameters<FeePort['calculateFee']>[0];
export type VerificationLevel = Parameters<FeePort['getLimits']>[0];
export type FeeLimits = Awaited<ReturnType<FeePort['getLimits']>>;

export interface FakeFeeOptions {
  fee?: (input: FeeCalculationInput) => Money | Promise<Money>;
  commission?: (fee: Money) => Money | Promise<Money>;
  limits?: Partial<Record<VerificationLevel, FeeLimits>>;
}

const DEFAULT_LIMITS: Record<VerificationLevel, FeeLimits> = {
  BASIC: {
    daily: Money.of(DEFAULT_BUSINESS_RULES.dailyLimit.BASIC),
    minSingle: Money.of(DEFAULT_BUSINESS_RULES.minSingle),
    maxSingle: Money.of(DEFAULT_BUSINESS_RULES.maxSingle),
  },
  VERIFIED: {
    daily: Money.of(DEFAULT_BUSINESS_RULES.dailyLimit.VERIFIED),
    minSingle: Money.of(DEFAULT_BUSINESS_RULES.minSingle),
    maxSingle: Money.of(DEFAULT_BUSINESS_RULES.maxSingle),
  },
};

export class FakeFee implements FeePort {
  private readonly feeHandler: (input: FeeCalculationInput) => Money | Promise<Money>;
  private readonly commissionHandler: (fee: Money) => Money | Promise<Money>;
  private readonly limits: Record<VerificationLevel, FeeLimits>;
  private readonly feeCallLog: FeeCalculationInput[] = [];
  private readonly commissionCallLog: Money[] = [];
  private readonly limitsCallLog: VerificationLevel[] = [];

  constructor(options: FakeFeeOptions = {}) {
    this.feeHandler =
      options.fee ?? (() => Money.of(DEFAULT_BUSINESS_RULES.fixedFee));
    this.commissionHandler =
      options.commission ??
      ((fee) =>
        fee.multiply(
          String(DEFAULT_BUSINESS_RULES.commissionPercentage / 100),
        ));
    this.limits = {
      BASIC: options.limits?.BASIC ?? DEFAULT_LIMITS.BASIC,
      VERIFIED: options.limits?.VERIFIED ?? DEFAULT_LIMITS.VERIFIED,
    };
  }

  async calculateFee(input: FeeCalculationInput): Promise<Money> {
    this.feeCallLog.push({ ...input });
    return this.feeHandler(input);
  }

  async calculateCommission(fee: Money): Promise<Money> {
    this.commissionCallLog.push(fee);
    return this.commissionHandler(fee);
  }

  async getLimits(verificationLevel: VerificationLevel): Promise<FeeLimits> {
    this.limitsCallLog.push(verificationLevel);
    const limits = this.limits[verificationLevel];
    return {
      daily: limits.daily,
      minSingle: limits.minSingle,
      maxSingle: limits.maxSingle,
    };
  }

  get feeCalls(): FeeCalculationInput[] {
    return this.feeCallLog.map((call) => ({ ...call }));
  }

  get commissionCalls(): Money[] {
    return [...this.commissionCallLog];
  }

  get limitsCalls(): VerificationLevel[] {
    return [...this.limitsCallLog];
  }
}

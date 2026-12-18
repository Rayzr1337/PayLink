import { NotFoundError } from '../../../shared/errors';
import type {
  FeeRuleData,
  FeeRuleRepository,
  LimitConfigData,
  UpdateFeeRuleInput,
  UpdateLimitConfigInput,
  VerificationLevelValue,
} from '../application/fee-rule.repository';

export class InMemoryFeeRuleRepository implements FeeRuleRepository {
  private readonly rules: FeeRuleData[];
  private readonly limits: Map<VerificationLevelValue, LimitConfigData>;

  constructor(
    initialRules: readonly FeeRuleData[] = [],
    initialLimits: readonly LimitConfigData[] = [],
  ) {
    this.rules = initialRules.map((rule) => this.cloneRule(rule));
    this.limits = new Map(
      initialLimits.map((limit) => [
        limit.verificationLevel,
        this.cloneLimit(limit),
      ]),
    );
  }

  async findBillerRulesByBillerName(
    billerName: string,
  ): Promise<FeeRuleData[]> {
    const normalized = billerName.trim().toUpperCase();
    return this.rules
      .filter(
        (rule) =>
          rule.billerId !== null &&
          rule.billerServiceId === null &&
          rule.billerName.trim().toUpperCase() === normalized,
      )
      .map((rule) => this.cloneRule(rule));
  }

  async findAllBillerRules(): Promise<FeeRuleData[]> {
    return this.rules
      .filter((rule) => rule.billerId !== null && rule.billerServiceId === null)
      .map((rule) => this.cloneRule(rule));
  }

  async findFeeRuleById(feeRuleId: string): Promise<FeeRuleData | null> {
    const found = this.rules.find((rule) => rule.feeRuleId === feeRuleId);
    return found ? this.cloneRule(found) : null;
  }

  async updateFeeRule(input: UpdateFeeRuleInput): Promise<FeeRuleData> {
    const index = this.rules.findIndex(
      (rule) => rule.feeRuleId === input.feeRuleId,
    );
    if (index === -1) {
      throw new NotFoundError(`FeeRule ${input.feeRuleId} not found`);
    }

    const existing = this.rules[index];
    const base = {
      feeRuleId: existing.feeRuleId,
      billerId: existing.billerId,
      billerServiceId: existing.billerServiceId,
      billerName: existing.billerName,
      minFee: input.minFee,
      startAtUtc: new Date(input.startAtUtc.getTime()),
      endAtUtc: input.endAtUtc ? new Date(input.endAtUtc.getTime()) : null,
      tiers: input.type === 'TIERED' ? [...input.tiers] : [],
    };

    let updated: FeeRuleData;
    switch (input.type) {
      case 'FIXED':
        updated = { ...base, type: 'FIXED', amount: input.amount };
        break;
      case 'PERCENTAGE':
        updated = {
          ...base,
          type: 'PERCENTAGE',
          percentage: input.percentage,
        };
        break;
      case 'TIERED':
        updated = { ...base, type: 'TIERED' };
        break;
      case 'PROMOTION':
        updated = { ...base, type: 'PROMOTION' };
        break;
    }

    this.rules[index] = updated;
    return this.cloneRule(updated);
  }

  async findLimitConfig(
    verificationLevel: VerificationLevelValue,
  ): Promise<LimitConfigData | null> {
    const found = this.limits.get(verificationLevel);
    return found ? this.cloneLimit(found) : null;
  }

  async findAllLimitConfigs(): Promise<LimitConfigData[]> {
    return Array.from(this.limits.values(), (limit) =>
      this.cloneLimit(limit),
    );
  }

  async updateLimitConfig(
    input: UpdateLimitConfigInput,
  ): Promise<LimitConfigData> {
    const existing = this.limits.get(input.verificationLevel);
    if (!existing) {
      throw new NotFoundError(
        `LimitConfig for ${input.verificationLevel} not found`,
      );
    }

    const updated: LimitConfigData = {
      limitConfigId: existing.limitConfigId,
      verificationLevel: input.verificationLevel,
      dailyLimit: input.dailyLimit,
      minSinglePayment: input.minSinglePayment,
      maxSinglePayment: input.maxSinglePayment,
    };
    this.limits.set(input.verificationLevel, updated);
    return this.cloneLimit(updated);
  }

  private cloneRule(rule: FeeRuleData): FeeRuleData {
    return {
      ...rule,
      startAtUtc: new Date(rule.startAtUtc.getTime()),
      endAtUtc: rule.endAtUtc ? new Date(rule.endAtUtc.getTime()) : null,
      tiers: rule.tiers.map((tier) => ({ ...tier })),
    };
  }

  private cloneLimit(limit: LimitConfigData): LimitConfigData {
    return { ...limit };
  }
}

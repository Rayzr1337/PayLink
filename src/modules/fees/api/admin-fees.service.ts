import { Inject, Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { BusinessRuleError, NotFoundError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { AUDIT_PORT, type AuditPort } from '../../../shared/ports';
import { sortAndValidateFeeTiers } from '../application/build-fee-calculation-config';
import {
  FEE_RULE_REPOSITORY,
  type FeeRuleData,
  type FeeRuleRepository,
  type FeeRuleTypeValue,
  type FeeTierData,
  type LimitConfigData,
  type UpdateFeeRuleInput,
  type VerificationLevelValue,
} from '../application/fee-rule.repository';
import type { UpdateFeeRuleDto, UpdateLimitConfigDto } from './admin-fees.dto';

const VALID_RULE_TYPES: ReadonlySet<string> = new Set([
  'FIXED',
  'PERCENTAGE',
  'TIERED',
  'PROMOTION',
]);

const VALID_VERIFICATION_LEVELS: ReadonlySet<string> = new Set([
  'BASIC',
  'VERIFIED',
]);

@Injectable()
export class AdminFeesService {
  constructor(
    @Inject(FEE_RULE_REPOSITORY)
    private readonly feeRuleRepository: FeeRuleRepository,
    @Inject(AUDIT_PORT)
    private readonly auditPort: AuditPort,
  ) {}

  async listFeeRules(): Promise<FeeRuleData[]> {
    return this.feeRuleRepository.findAllBillerRules();
  }

  async updateFeeRule(
    actorId: string,
    dto: UpdateFeeRuleDto,
  ): Promise<FeeRuleData> {
    const actor = requireNonEmptyString(actorId, 'ACTOR_REQUIRED', 'Actor ID');
    if (!dto || typeof dto !== 'object') {
      throw new BusinessRuleError('INVALID_DTO', 'Request body is required');
    }

    const feeRuleId = requireNonEmptyString(
      dto.feeRuleId,
      'INVALID_DTO',
      'feeRuleId',
    );
    const reason = requireReason(dto.reason);

    if (typeof dto.type !== 'string' || !VALID_RULE_TYPES.has(dto.type)) {
      throw new BusinessRuleError('INVALID_DTO', 'Invalid fee rule type');
    }
    const type = dto.type as FeeRuleTypeValue;

    const startAtUtc = parseUtcDate(dto.startAtUtc, 'startAtUtc');
    const endAtUtc =
      dto.endAtUtc === null ? null : parseUtcDate(dto.endAtUtc, 'endAtUtc');

    if (endAtUtc !== null && startAtUtc.getTime() >= endAtUtc.getTime()) {
      throw new BusinessRuleError(
        'INVALID_FEE_WINDOW',
        'startAtUtc must be before endAtUtc',
      );
    }

    const minFee = parseNonNegativeMoney(dto.minFee, 'minFee');
    const repoInput = buildUpdateFeeRuleInput(
      feeRuleId,
      type,
      dto,
      minFee,
      startAtUtc,
      endAtUtc,
    );

    const existing = await this.feeRuleRepository.findFeeRuleById(feeRuleId);
    if (!existing) {
      throw new NotFoundError(`FeeRule ${feeRuleId} not found`);
    }

    const updated = await this.feeRuleRepository.updateFeeRule(repoInput);
    await this.auditPort.record({
      actor,
      action: 'UPDATE_FEE_RULE',
      entityType: 'FeeRule',
      entityId: updated.feeRuleId,
      reason,
    });

    return updated;
  }

  async listLimitConfigs(): Promise<LimitConfigData[]> {
    return this.feeRuleRepository.findAllLimitConfigs();
  }

  async updateLimitConfig(
    actorId: string,
    dto: UpdateLimitConfigDto,
  ): Promise<LimitConfigData> {
    const actor = requireNonEmptyString(actorId, 'ACTOR_REQUIRED', 'Actor ID');
    if (!dto || typeof dto !== 'object') {
      throw new BusinessRuleError('INVALID_DTO', 'Request body is required');
    }

    const reason = requireReason(dto.reason);

    if (
      typeof dto.verificationLevel !== 'string' ||
      !VALID_VERIFICATION_LEVELS.has(dto.verificationLevel)
    ) {
      throw new BusinessRuleError(
        'INVALID_DTO',
        'Invalid verificationLevel (expected BASIC or VERIFIED)',
      );
    }
    const verificationLevel = dto.verificationLevel as VerificationLevelValue;

    const dailyLimit = parseNonNegativeMoney(dto.dailyLimit, 'dailyLimit');
    const minSinglePayment = parseNonNegativeMoney(
      dto.minSinglePayment,
      'minSinglePayment',
    );
    const maxSinglePayment = parseNonNegativeMoney(
      dto.maxSinglePayment,
      'maxSinglePayment',
    );

    if (minSinglePayment.isGreaterThan(maxSinglePayment)) {
      throw new BusinessRuleError(
        'INVALID_LIMIT_RANGE',
        'minSinglePayment must not be greater than maxSinglePayment',
      );
    }

    const existing =
      await this.feeRuleRepository.findLimitConfig(verificationLevel);
    if (!existing) {
      throw new NotFoundError(
        `LimitConfig for ${verificationLevel} not found`,
      );
    }

    const updated = await this.feeRuleRepository.updateLimitConfig({
      verificationLevel,
      dailyLimit,
      minSinglePayment,
      maxSinglePayment,
    });

    await this.auditPort.record({
      actor,
      action: 'UPDATE_LIMIT_CONFIG',
      entityType: 'LimitConfig',
      entityId: updated.limitConfigId,
      reason,
    });

    return updated;
  }
}

function requireNonEmptyString(
  value: unknown,
  rule: string,
  field: string,
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BusinessRuleError(rule, `${field} is required`);
  }
  return value.trim();
}

function requireReason(reason: unknown): string {
  if (typeof reason !== 'string' || reason.trim().length === 0) {
    throw new BusinessRuleError(
      'REASON_REQUIRED',
      'A non-empty reason is required',
    );
  }
  return reason.trim();
}

function parseUtcDate(value: unknown, field: string): Date {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BusinessRuleError('INVALID_DTO', `${field} must be an ISO date`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BusinessRuleError('INVALID_DTO', `${field} is not a valid date`);
  }
  return date;
}

function parseNonNegativeMoney(value: unknown, field: string): Money {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BusinessRuleError(
      'INVALID_DTO',
      `${field} must be a non-empty money string`,
    );
  }

  let parsed: Money;
  try {
    parsed = Money.of(value);
  } catch {
    throw new BusinessRuleError('INVALID_DTO', `${field} is not valid money`);
  }

  if (parsed.isNegative()) {
    throw new BusinessRuleError(
      'INVALID_DTO',
      `${field} must not be negative`,
    );
  }

  return parsed;
}

function parsePercentagePoints(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BusinessRuleError(
      'INVALID_DTO',
      'value must be a percentage string',
    );
  }

  let decimal: Decimal;
  try {
    decimal = new Decimal(value.trim());
  } catch {
    throw new BusinessRuleError('INVALID_DTO', 'value is not a valid number');
  }

  if (!decimal.isFinite() || decimal.isNegative()) {
    throw new BusinessRuleError(
      'INVALID_DTO',
      'percentage value must be a non-negative finite number',
    );
  }

  return decimal.toFixed(2);
}

function buildUpdateFeeRuleInput(
  feeRuleId: string,
  type: FeeRuleTypeValue,
  dto: UpdateFeeRuleDto,
  minFee: Money,
  startAtUtc: Date,
  endAtUtc: Date | null,
): UpdateFeeRuleInput {
  switch (type) {
    case 'FIXED':
      return {
        feeRuleId,
        type,
        amount: parseNonNegativeMoney(dto.value, 'value'),
        minFee,
        startAtUtc,
        endAtUtc,
      };
    case 'PERCENTAGE':
      return {
        feeRuleId,
        type,
        percentage: parsePercentagePoints(dto.value),
        minFee,
        startAtUtc,
        endAtUtc,
      };
    case 'TIERED': {
      if (!Array.isArray(dto.tiers) || dto.tiers.length === 0) {
        throw new BusinessRuleError(
          'INVALID_DTO',
          'tiers must be a non-empty array for TIERED fee rules',
        );
      }
      const parsedTiers: FeeTierData[] = dto.tiers.map((tier, index) => {
        if (!tier || typeof tier !== 'object') {
          throw new BusinessRuleError(
            'INVALID_DTO',
            `tiers[${index}] must be an object`,
          );
        }
        return {
          upToAmount:
            tier.upToAmount === null
              ? null
              : parseNonNegativeMoney(
                  tier.upToAmount,
                  `tiers[${index}].upToAmount`,
                ),
          fee: parseNonNegativeMoney(tier.fee, `tiers[${index}].fee`),
        };
      });
      return {
        feeRuleId,
        type,
        minFee,
        startAtUtc,
        endAtUtc,
        tiers: sortAndValidateFeeTiers(parsedTiers),
      };
    }
    case 'PROMOTION':
      return {
        feeRuleId,
        type,
        minFee,
        startAtUtc,
        endAtUtc,
      };
  }
}

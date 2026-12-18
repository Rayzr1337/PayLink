import { BusinessRuleError } from '../../../shared/errors';
import type { Money } from '../../../shared/money';
import { sortAndValidateFeeTiers } from '../application/fee-tier-sorting';
import type {
  FeeRuleTypeValue,
  FeeTierData,
  UpdateFeeRuleInput,
} from '../application/fee-rule.repository';
import type { UpdateFeeRuleDto } from './admin-fees.dto';
import {
  parseNonNegativeMoney,
  parsePercentagePoints,
  parseUtcDate,
  requireActorId,
  requireNonEmptyString,
  requireReason,
  requireRequestBody,
} from './admin-fees.validation';

const VALID_RULE_TYPES: ReadonlySet<string> = new Set([
  'FIXED',
  'PERCENTAGE',
  'TIERED',
  'PROMOTION',
]);

export interface ValidatedUpdateFeeRule {
  readonly actor: string;
  readonly reason: string;
  readonly input: UpdateFeeRuleInput;
}

export function validateUpdateFeeRule(
  actorId: string,
  dto: UpdateFeeRuleDto,
): ValidatedUpdateFeeRule {
  const actor = requireActorId(actorId);
  requireRequestBody(dto);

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
  const input = buildUpdateFeeRuleInput(
    feeRuleId,
    type,
    dto,
    minFee,
    startAtUtc,
    endAtUtc,
  );

  return { actor, reason, input };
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
      const parsedTiers = dto.tiers.map((tier, index) => {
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
      const parsedTiersWithMoney: FeeTierData[] = parsedTiers;
      return {
        feeRuleId,
        type,
        minFee,
        startAtUtc,
        endAtUtc,
        tiers: sortAndValidateFeeTiers(parsedTiersWithMoney),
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

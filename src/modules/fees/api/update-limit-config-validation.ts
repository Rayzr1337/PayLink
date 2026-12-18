import { BusinessRuleError } from '../../../shared/errors';
import type {
  UpdateLimitConfigInput,
  VerificationLevelValue,
} from '../application/fee-rule.repository';
import type { UpdateLimitConfigDto } from './admin-fees.dto';
import {
  parseNonNegativeMoney,
  requireActorId,
  requireReason,
  requireRequestBody,
} from './admin-fees.validation';

const VALID_VERIFICATION_LEVELS: ReadonlySet<string> = new Set([
  'BASIC',
  'VERIFIED',
]);

export interface ValidatedUpdateLimitConfig {
  readonly actor: string;
  readonly reason: string;
  readonly input: UpdateLimitConfigInput;
}

export function validateUpdateLimitConfig(
  actorId: string,
  dto: UpdateLimitConfigDto,
): ValidatedUpdateLimitConfig {
  const actor = requireActorId(actorId);
  requireRequestBody(dto);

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

  return {
    actor,
    reason,
    input: {
      verificationLevel,
      dailyLimit,
      minSinglePayment,
      maxSinglePayment,
    },
  };
}

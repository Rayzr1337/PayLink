import { Inject, Injectable } from '@nestjs/common';
import { NotFoundError } from '../../../shared/errors';
import { AUDIT_PORT, type AuditPort } from '../../../shared/ports';
import {
  FEE_RULE_REPOSITORY,
  type FeeRuleData,
  type FeeRuleRepository,
  type LimitConfigData,
} from '../application/fee-rule.repository';
import type { UpdateFeeRuleDto, UpdateLimitConfigDto } from './admin-fees.dto';
import { validateUpdateFeeRule } from './update-fee-rule-validation';
import { validateUpdateLimitConfig } from './update-limit-config-validation';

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
    const { actor, reason, input } = validateUpdateFeeRule(actorId, dto);

    const existing = await this.feeRuleRepository.findFeeRuleById(
      input.feeRuleId,
    );
    if (!existing) {
      throw new NotFoundError(`FeeRule ${input.feeRuleId} not found`);
    }

    const updated = await this.feeRuleRepository.updateFeeRule(input);
    await this.recordAudit(
      actor,
      'UPDATE_FEE_RULE',
      'FeeRule',
      updated.feeRuleId,
      reason,
    );

    return updated;
  }

  async listLimitConfigs(): Promise<LimitConfigData[]> {
    return this.feeRuleRepository.findAllLimitConfigs();
  }

  async updateLimitConfig(
    actorId: string,
    dto: UpdateLimitConfigDto,
  ): Promise<LimitConfigData> {
    const { actor, reason, input } = validateUpdateLimitConfig(actorId, dto);

    const existing = await this.feeRuleRepository.findLimitConfig(
      input.verificationLevel,
    );
    if (!existing) {
      throw new NotFoundError(
        `LimitConfig for ${input.verificationLevel} not found`,
      );
    }

    const updated = await this.feeRuleRepository.updateLimitConfig(input);
    await this.recordAudit(
      actor,
      'UPDATE_LIMIT_CONFIG',
      'LimitConfig',
      updated.limitConfigId,
      reason,
    );

    return updated;
  }

  private recordAudit(
    actor: string,
    action: string,
    entityType: string,
    entityId: string,
    reason: string,
  ): Promise<void> {
    return this.auditPort.record({ actor, action, entityType, entityId, reason });
  }
}

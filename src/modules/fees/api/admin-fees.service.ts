import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_PORT, type AuditPort } from '../../../shared/ports';
import {
  FEE_RULE_REPOSITORY,
  type FeeRuleData,
  type FeeRuleRepository,
  type LimitConfigData,
} from '../application/fee-rule.repository';
import type { UpdateFeeRuleDto, UpdateLimitConfigDto } from './admin-fees.dto';

@Injectable()
export class AdminFeesService {
  constructor(
    @Inject(FEE_RULE_REPOSITORY)
    private readonly feeRuleRepository: FeeRuleRepository,
    @Inject(AUDIT_PORT)
    private readonly auditPort: AuditPort,
  ) {}

  async listFeeRules(): Promise<FeeRuleData[]> {
    throw new Error('Not implemented');
  }

  async updateFeeRule(
    _actorId: string,
    _dto: UpdateFeeRuleDto,
  ): Promise<FeeRuleData> {
    throw new Error('Not implemented');
  }

  async listLimitConfigs(): Promise<LimitConfigData[]> {
    throw new Error('Not implemented');
  }

  async updateLimitConfig(
    _actorId: string,
    _dto: UpdateLimitConfigDto,
  ): Promise<LimitConfigData> {
    throw new Error('Not implemented');
  }
}

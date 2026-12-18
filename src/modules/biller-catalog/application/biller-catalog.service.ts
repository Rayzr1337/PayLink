import { Inject, Injectable } from '@nestjs/common';
import type { Money } from '../../../shared/money';
import type { CatalogPort } from '../../../shared/ports';
import {
  BILLER_CATALOG_REPOSITORY,
  type BillerCatalogRepository,
} from './biller-catalog.repository';

export type CatalogServiceView = Awaited<
  ReturnType<CatalogPort['getService']>
>;

export interface BillerListItem {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly active: boolean;
}

export interface BillerServiceListItem {
  readonly id: string;
  readonly name: string;
  readonly requiredFields: readonly string[];
  readonly minAmount: Money;
  readonly maxAmount: Money;
  readonly active: boolean;
}

@Injectable()
export class BillerCatalogService implements CatalogPort {
  constructor(
    @Inject(BILLER_CATALOG_REPOSITORY)
    private readonly repository: BillerCatalogRepository,
  ) {}

  async getService(serviceId: string): Promise<CatalogServiceView> {
    void serviceId;
    throw new Error('not implemented');
  }

  async listBillers(): Promise<BillerListItem[]> {
    throw new Error('not implemented');
  }

  async listServicesByBiller(
    billerId: string,
  ): Promise<BillerServiceListItem[]> {
    void billerId;
    throw new Error('not implemented');
  }
}

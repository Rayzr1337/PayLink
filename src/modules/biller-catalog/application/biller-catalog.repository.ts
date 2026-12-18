import type { Money } from '../../../shared/money';

export interface BillerEntity {
  readonly billerId: string;
  readonly name: string;
  readonly active: boolean;
}

export interface BillerServiceEntity {
  readonly billerServiceId: string;
  readonly billerId: string;
  readonly name: string;
  readonly requiredFields: readonly string[];
  readonly minAmount: Money;
  readonly maxAmount: Money;
  readonly active: boolean;
}

export interface BillerServiceWithBiller {
  readonly service: BillerServiceEntity;
  readonly biller: BillerEntity;
}

export interface BillerCatalogRepository {
  findAllBillers(): Promise<BillerEntity[]>;
  findBillerById(billerId: string): Promise<BillerEntity | null>;
  findServicesByBillerId(billerId: string): Promise<BillerServiceEntity[]>;
  findServiceById(
    serviceId: string,
  ): Promise<BillerServiceWithBiller | null>;
}

export const BILLER_CATALOG_REPOSITORY = Symbol('BILLER_CATALOG_REPOSITORY');

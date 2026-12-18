import type {
  BillerEntity,
  BillerServiceEntity,
} from '../application/biller-catalog.repository';

export interface DecimalLike {
  toString(): string;
}

export interface PrismaBillerRow {
  readonly billerId: string;
  readonly name: string;
  readonly active: boolean;
}

export interface PrismaBillerServiceRow {
  readonly billerServiceId: string;
  readonly billerId: string;
  readonly name: string;
  readonly requiredInputFields: readonly string[];
  readonly minAmount: DecimalLike;
  readonly maxAmount: DecimalLike;
  readonly active: boolean;
}

export function mapPrismaBillerToEntity(row: PrismaBillerRow): BillerEntity {
  void row;
  throw new Error('not implemented');
}

export function mapPrismaBillerServiceToEntity(
  row: PrismaBillerServiceRow,
): BillerServiceEntity {
  void row;
  throw new Error('not implemented');
}

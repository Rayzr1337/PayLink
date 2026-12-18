import { Money } from '../../../shared/money';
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
  readonly requiredInputFields: unknown;
  readonly minAmount: DecimalLike;
  readonly maxAmount: DecimalLike;
  readonly active: boolean;
}

export function mapPrismaBillerToEntity(row: PrismaBillerRow): BillerEntity {
  return {
    billerId: row.billerId,
    name: row.name,
    active: row.active,
  };
}

export function mapPrismaBillerServiceToEntity(
  row: PrismaBillerServiceRow,
): BillerServiceEntity {
  const requiredFields = Array.isArray(row.requiredInputFields)
    ? row.requiredInputFields.map((field) => String(field))
    : [];

  return {
    billerServiceId: row.billerServiceId,
    billerId: row.billerId,
    name: row.name,
    requiredFields,
    minAmount: Money.of(row.minAmount.toString()),
    maxAmount: Money.of(row.maxAmount.toString()),
    active: row.active,
  };
}

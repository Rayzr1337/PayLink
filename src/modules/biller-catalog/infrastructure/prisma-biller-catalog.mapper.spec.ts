import { Money } from '../../../shared/money';
import {
  mapPrismaBillerServiceToEntity,
  mapPrismaBillerToEntity,
  type DecimalLike,
} from './prisma-biller-catalog.mapper';

function dec(value: string): DecimalLike {
  return { toString: () => value };
}

describe('prisma-biller-catalog mapper', () => {
  it('maps a Prisma Biller row to a biller entity', () => {
    expect(
      mapPrismaBillerToEntity({
        billerId: 'biller-electroco',
        name: 'ElectroCo',
        active: true,
      }),
    ).toEqual({
      billerId: 'biller-electroco',
      name: 'ElectroCo',
      active: true,
    });
  });

  it('maps a Prisma BillerService row converting Decimal amounts to Money and JSON requiredInputFields to requiredFields', () => {
    expect(
      mapPrismaBillerServiceToEntity({
        billerServiceId: 'service-electricity',
        billerId: 'biller-electroco',
        name: 'Electricity',
        requiredInputFields: ['meterNumber'],
        minAmount: dec('5.00'),
        maxAmount: dec('10000.00'),
        active: true,
      }),
    ).toEqual({
      billerServiceId: 'service-electricity',
      billerId: 'biller-electroco',
      name: 'Electricity',
      requiredFields: ['meterNumber'],
      minAmount: Money.of('5.00'),
      maxAmount: Money.of('10000.00'),
      active: true,
    });
  });
});

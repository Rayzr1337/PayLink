import { NotFoundError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { InMemoryBillerCatalogRepository } from '../testing/in-memory-biller-catalog.repository';
import type {
  BillerEntity,
  BillerServiceEntity,
} from './biller-catalog.repository';
import { BillerCatalogService } from './biller-catalog.service';

const billers: BillerEntity[] = [
  { billerId: 'biller-electroco', name: 'ElectroCo', active: true },
  { billerId: 'biller-disabled', name: 'AquaCo', active: false },
];

const services: BillerServiceEntity[] = [
  {
    billerServiceId: 'service-electricity',
    billerId: 'biller-electroco',
    name: 'Electricity',
    requiredFields: ['meterNumber'],
    minAmount: Money.of('5.00'),
    maxAmount: Money.of('10000.00'),
    active: true,
  },
  {
    billerServiceId: 'service-disabled',
    billerId: 'biller-electroco',
    name: 'Water',
    requiredFields: ['accountNumber'],
    minAmount: Money.of('5.00'),
    maxAmount: Money.of('10000.00'),
    active: false,
  },
  {
    billerServiceId: 'service-disabled-biller',
    billerId: 'biller-disabled',
    name: 'Water',
    requiredFields: ['accountNumber'],
    minAmount: Money.of('5.00'),
    maxAmount: Money.of('10000.00'),
    active: true,
  },
];

describe('BillerCatalogService (CatalogPort)', () => {
  function createService(): BillerCatalogService {
    const repository = new InMemoryBillerCatalogRepository(billers, services);
    return new BillerCatalogService(repository);
  }

  it('returns service fields for a seeded service', async () => {
    const result = await createService().getService('service-electricity');

    expect(result).toEqual({
      serviceId: 'service-electricity',
      billerCode: 'ELECTROCO',
      requiredFields: ['meterNumber'],
      minAmount: Money.of('5.00'),
      maxAmount: Money.of('10000.00'),
      active: true,
    });
  });

  it('returns active false when the biller is disabled', async () => {
    const result = await createService().getService('service-disabled-biller');

    expect(result.active).toBe(false);
  });

  it('returns active false when the service is disabled', async () => {
    const result = await createService().getService('service-disabled');

    expect(result.active).toBe(false);
  });

  it('throws NotFoundError for an unknown service', async () => {
    await expect(createService().getService('missing-service')).rejects.toThrow(
      NotFoundError,
    );
  });

  it('resolves a biller code to the owned biller ID', async () => {
    await expect(createService().findIdByCode(' electroco ')).resolves.toBe(
      'biller-electroco',
    );
  });

  it('throws NotFoundError for an unknown biller code', async () => {
    await expect(createService().findIdByCode('MISSING')).rejects.toThrow(
      NotFoundError,
    );
  });
});

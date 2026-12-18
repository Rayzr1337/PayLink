import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../../generated/prisma/client';
import type { PrismaService } from '../../../prisma/prisma.service';
import { PrismaBillerCatalogRepository } from './prisma-biller-catalog.repository';

describe('PrismaBillerCatalogRepository (integration)', () => {
  let prisma: PrismaClient | undefined;
  let repository: PrismaBillerCatalogRepository;

  beforeAll(async () => {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL must be set to run integration tests');
    }
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    await prisma.$connect();
    repository = new PrismaBillerCatalogRepository(
      prisma as unknown as PrismaService,
    );
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('reads the seeded ElectroCo Electricity service with Money bounds and required fields', async () => {
    const found = await repository.findServiceById(
      '00000000-0000-4000-8000-000000000031',
    );

    expect(found).not.toBeNull();
    expect(found?.biller.name).toBe('ElectroCo');
    expect(found?.service.name).toBe('Electricity');
    expect(found?.service.requiredFields).toEqual(['meterNumber']);
    expect(found?.service.minAmount.toString()).toBe('5.00');
    expect(found?.service.maxAmount.toString()).toBe('10000.00');
    expect(found?.biller.active && found?.service.active).toBe(true);
  });
});

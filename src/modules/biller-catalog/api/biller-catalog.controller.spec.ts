import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Money } from '../../../shared/money';
import { BILLER_CATALOG_REPOSITORY } from '../application/biller-catalog.repository';
import { BillerCatalogService } from '../application/biller-catalog.service';
import { InMemoryBillerCatalogRepository } from '../testing/in-memory-biller-catalog.repository';
import { BillerCatalogController } from './biller-catalog.controller';

describe('BillerCatalogController', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const repository = new InMemoryBillerCatalogRepository(
      [
        { billerId: 'biller-electroco', name: 'ElectroCo', active: true },
        { billerId: 'biller-aquaco', name: 'AquaCo', active: false },
      ],
      [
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
          billerServiceId: 'service-water',
          billerId: 'biller-electroco',
          name: 'Water',
          requiredFields: ['accountNumber'],
          minAmount: Money.of('5.00'),
          maxAmount: Money.of('10000.00'),
          active: false,
        },
        {
          billerServiceId: 'service-aquaco-water',
          billerId: 'biller-aquaco',
          name: 'Water',
          requiredFields: ['accountNumber'],
          minAmount: Money.of('5.00'),
          maxAmount: Money.of('10000.00'),
          active: true,
        },
      ],
    );

    const moduleRef = await Test.createTestingModule({
      controllers: [BillerCatalogController],
      providers: [
        BillerCatalogService,
        { provide: BILLER_CATALOG_REPOSITORY, useValue: repository },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /billers lists billers with id, name, code, and active', async () => {
    const res = await request(app.getHttpServer()).get('/billers').expect(200);

    expect(res.body).toEqual([
      { id: 'biller-electroco', name: 'ElectroCo', code: 'ELECTROCO', active: true },
      { id: 'biller-aquaco', name: 'AquaCo', code: 'AQUACO', active: false },
    ]);
  });

  it('GET /billers/:id/services lists that biller services with id, name, requiredFields, amounts, and active', async () => {
    const res = await request(app.getHttpServer())
      .get('/billers/biller-electroco/services')
      .expect(200);

    expect(res.body).toEqual([
      {
        id: 'service-electricity',
        name: 'Electricity',
        requiredFields: ['meterNumber'],
        minAmount: '5.00',
        maxAmount: '10000.00',
        active: true,
      },
      {
        id: 'service-water',
        name: 'Water',
        requiredFields: ['accountNumber'],
        minAmount: '5.00',
        maxAmount: '10000.00',
        active: false,
      },
    ]);
  });

  it('GET /billers/:id/services returns 404 for an unknown biller id', async () => {
    await request(app.getHttpServer())
      .get('/billers/missing-biller/services')
      .expect(404);
  });
});

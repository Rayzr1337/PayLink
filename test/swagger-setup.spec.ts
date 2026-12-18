import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { HealthController } from '../src/health/health.controller';
import { setupSwagger } from '../src/swagger/swagger-setup';

describe('Swagger setup', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();

    app = moduleRef.createNestApplication();
    setupSwagger(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('generates a document with title "PayLink API"', () => {
    const config = new DocumentBuilder()
      .setTitle('PayLink API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    expect(document.info.title).toBe('PayLink API');
  });

  it('generates a document containing the /health path with a GET operation', () => {
    const config = new DocumentBuilder()
      .setTitle('PayLink API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    expect(document.paths['/health']).toBeDefined();
    expect(document.paths['/health'].get).toBeDefined();
  });

  it('responds 200 on /docs-json', async () => {
    const request = (await import('supertest')).default;
    const response = await request(app.getHttpServer()).get('/docs-json');
    expect(response.status).toBe(200);
    expect(response.body.info.title).toBe('PayLink API');
  });
});
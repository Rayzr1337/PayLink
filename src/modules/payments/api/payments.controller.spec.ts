import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthGuard } from '../../accounts-wallet/api/auth/auth.guard';
import { RolesGuard } from '../../accounts-wallet/api/auth/roles.guard';
import { DomainExceptionFilter } from '../../accounts-wallet/api/filters/domain-exception.filter';
import type { UserRecord } from '../../accounts-wallet/application/ports/user-repository.port';
import { PaymentStatus } from '../domain/payment-status';
import { PaymentService } from '../application/payment-service';
import { PaymentsController } from './payments.controller';
import {
  BusinessRuleError,
  IdempotencyConflictError,
} from '../../../shared/errors';

const CUSTOMER_ID = '00000000-0000-4000-8000-000000000001';
const AGENT_ID = '00000000-0000-4000-8000-000000000002';

function user(role: UserRecord['role'], userId = CUSTOMER_ID): UserRecord {
  return {
    userId,
    role,
    name: role,
    phone: '0000000000',
    email: null,
    verificationLevel: 'BASIC',
  };
}

describe('PaymentsController', () => {
  let app: INestApplication<App>;
  let paymentService: {
    inquiry: jest.Mock;
    payWithOutcome: jest.Mock;
    getPayment: jest.Mock;
    getByReference: jest.Mock;
    getSupportDetails: jest.Mock;
    requestRefund: jest.Mock;
    approveRefund: jest.Mock;
  };

  beforeEach(async () => {
    paymentService = {
      inquiry: jest.fn().mockResolvedValue({
        billAmount: '100.00',
        fee: '2.50',
        total: '102.50',
      }),
      payWithOutcome: jest.fn().mockResolvedValue({
        created: true,
        result: { reference: 'PL-20261218-00000001', status: PaymentStatus.COMPLETED },
      }),
      getPayment: jest.fn().mockResolvedValue({ userId: CUSTOMER_ID }),
      getByReference: jest.fn().mockResolvedValue({ reference: 'r' }),
      getSupportDetails: jest.fn().mockResolvedValue({
        history: [{ to: PaymentStatus.COMPLETED, reason: 'confirmed' }],
        ledger: [{ type: 'CHARGE' }],
        audit: [{ action: 'CHARGE_PAYMENT' }],
      }),
      requestRefund: jest.fn().mockResolvedValue({ status: 'REQUESTED' }),
      approveRefund: jest.fn().mockResolvedValue({ status: PaymentStatus.REFUNDED }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [
        RolesGuard,
        { provide: PaymentService, useValue: paymentService },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (context: {
          switchToHttp(): { getRequest(): { headers: Record<string, string>; user?: UserRecord } };
        }) => {
          const req = context.switchToHttp().getRequest();
          const role = req.headers['x-test-role'] as UserRecord['role'];
          req.user = user(role, req.headers['x-user-id'] ?? CUSTOMER_ID);
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();
  });

  afterEach(async () => {
    if (app) await app.close();
  });

  it('returns inquiry totals and rejects missing required inputs through the application service', async () => {
    await request(app.getHttpServer())
      .post('/payments/inquiry')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .send({ serviceId: 'service-1', customerInputs: { account: '123' } })
      .expect(200)
      .expect({ billAmount: '100.00', fee: '2.50', total: '102.50' });

    expect(paymentService.inquiry).toHaveBeenCalledWith({
      serviceId: 'service-1',
      customerInputs: { account: '123' },
    });

    await request(app.getHttpServer())
      .post('/payments/inquiry')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .send({ serviceId: 'service-1' })
      .expect(400);
  });

  it('requires an idempotency key and returns 201 for new results and 200 for retries', async () => {
    const body = {
      serviceId: 'service-1',
      customerInputs: { account: '123' },
      billAmount: '100.00',
    };
    const headers = { 'x-user-id': CUSTOMER_ID, 'x-test-role': 'CUSTOMER' };

    await request(app.getHttpServer())
      .post('/payments')
      .set(headers)
      .send(body)
      .expect(400);

    await request(app.getHttpServer())
      .post('/payments')
      .set(headers)
      .set('Idempotency-Key', 'payment-key')
      .send(body)
      .expect(201);

    paymentService.payWithOutcome.mockResolvedValueOnce({
      created: false,
      result: { reference: 'PL-20261218-00000001', status: PaymentStatus.COMPLETED },
    });
    await request(app.getHttpServer())
      .post('/payments')
      .set(headers)
      .set('Idempotency-Key', 'payment-key')
      .send(body)
      .expect(200);
  });

  it('keeps new rejected payments at 201 and maps domain errors and unexpected errors safely', async () => {
    paymentService.payWithOutcome.mockResolvedValueOnce({
      created: true,
      result: { reference: 'r', status: PaymentStatus.REJECTED },
    });
    await request(app.getHttpServer())
      .post('/payments')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .set('Idempotency-Key', 'rejected-key')
      .send({
        serviceId: 'service-1',
        customerInputs: { account: '123' },
        billAmount: '100.00',
      })
      .expect(201);

    paymentService.inquiry.mockRejectedValueOnce(
      new BusinessRuleError('SERVICE_INACTIVE', 'Service is inactive'),
    );
    const mapped = await request(app.getHttpServer())
      .post('/payments/inquiry')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .send({ serviceId: 'service-1', customerInputs: { account: '123' } })
      .expect(422);
    expect(mapped.body).toMatchObject({
      code: 'BUSINESS_RULE',
      rule: 'SERVICE_INACTIVE',
      reason: 'Service is inactive',
    });

    paymentService.payWithOutcome.mockRejectedValueOnce(
      new IdempotencyConflictError(),
    );
    await request(app.getHttpServer())
      .post('/payments')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .set('Idempotency-Key', 'conflict-key')
      .send({
        serviceId: 'service-1',
        customerInputs: { account: '123' },
        billAmount: '100.00',
      })
      .expect(409);

    paymentService.inquiry.mockRejectedValueOnce(
      new Error('private database connection detail'),
    );
    const unexpected = await request(app.getHttpServer())
      .post('/payments/inquiry')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .send({ serviceId: 'service-1', customerInputs: { account: '123' } })
      .expect(500);
    expect(JSON.stringify(unexpected.body)).not.toContain(
      'private database connection detail',
    );
  });

  it('enforces refund-request and approval roles', async () => {
    await request(app.getHttpServer())
      .post('/payments/ref-1/refund-requests')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .send({ reason: 'duplicate payment' })
      .expect(201);
    expect(paymentService.requestRefund).toHaveBeenCalledWith(
      'ref-1',
      CUSTOMER_ID,
      'duplicate payment',
    );

    await request(app.getHttpServer())
      .post('/payments/ref-1/refund-requests')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'AGENT')
      .send({ reason: 'not a customer request' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/support/payments/ref-1/refund-approval')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .expect(403);
    await request(app.getHttpServer())
      .post('/support/payments/ref-1/refund-approval')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'ADMIN')
      .expect(201);
  });

  it('allows agent on-behalf payments and rejects other roles', async () => {
    const body = {
      serviceId: 'service-1',
      customerInputs: { account: '123' },
      billAmount: '100.00',
      onBehalfOfUserId: CUSTOMER_ID,
    };
    await request(app.getHttpServer())
      .post('/payments')
      .set('x-user-id', AGENT_ID)
      .set('x-test-role', 'AGENT')
      .set('Idempotency-Key', 'agent-key')
      .send(body)
      .expect(201);
    expect(paymentService.payWithOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: CUSTOMER_ID,
        channel: 'AGENT_TERMINAL',
        agentUserId: AGENT_ID,
      }),
    );

    await request(app.getHttpServer())
      .post('/payments')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .set('Idempotency-Key', 'customer-key')
      .send(body)
      .expect(403);
  });

  it('limits customer lookups to their owner and support lookups to support/admin', async () => {
    await request(app.getHttpServer())
      .get('/payments/ref-1')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .expect(200);
    paymentService.getPayment.mockResolvedValueOnce({ userId: AGENT_ID });
    await request(app.getHttpServer())
      .get('/payments/ref-1')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .expect(403);

    await request(app.getHttpServer())
      .get('/support/payments/ref-1')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'CUSTOMER')
      .expect(403);
    const support = await request(app.getHttpServer())
      .get('/support/payments/ref-1')
      .set('x-user-id', CUSTOMER_ID)
      .set('x-test-role', 'SUPPORT')
      .expect(200);
    expect(support.body).toMatchObject({
      history: [{ to: PaymentStatus.COMPLETED, reason: 'confirmed' }],
      ledger: [{ type: 'CHARGE' }],
      audit: [{ action: 'CHARGE_PAYMENT' }],
    });
  });
});

import { Test } from '@nestjs/testing';
import { PAYMENT_RESULT_PORT } from './shared/ports';
import { PaymentService } from './modules/payments/application/payment-service';
import { AppModule } from './app.module';

describe('AppModule payment wiring', () => {
  it('resolves PaymentService as the real callback result provider', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const paymentService = moduleRef.get(PaymentService, { strict: false });
    const paymentResult = moduleRef.get(PAYMENT_RESULT_PORT, {
      strict: false,
    });

    expect(paymentService).toBeInstanceOf(PaymentService);
    expect(paymentResult).toBe(paymentService);

    await moduleRef.close();
  });
});

import { Test } from '@nestjs/testing';
import { AUDIT_PORT, FEE_PORT, FRAUD_PORT, PAYMENT_QUERY_PORT } from '../../shared/ports';
import { ACCOUNT_STATUS_PORT } from '../accounts-wallet/application/ports/account-status.port';
import { PrismaAccountStatusPort } from '../accounts-wallet/infrastructure/prisma-account-status.port';
import { FeesService } from '../fees/application/fees.service';
import { PaymentQueryModule } from '../payments/infrastructure/payment-query.module';
import { PrismaPaymentQuery } from '../payments/infrastructure/prisma-payment-query';
import { FraudService } from './application/fraud.service';
import { FraudModule } from './fraud.module';

describe('FraudModule provider wiring', () => {
  it('resolves FraudPort from real fee, payment-query, audit, and account-status modules', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [FraudModule],
    }).compile();

    expect(moduleRef.get(FRAUD_PORT)).toBeInstanceOf(FraudService);
    expect(moduleRef.get(FEE_PORT, { strict: false })).toBeInstanceOf(
      FeesService,
    );
    expect(
      moduleRef.get(PAYMENT_QUERY_PORT, { strict: false }),
    ).toBeInstanceOf(PrismaPaymentQuery);
    expect(
      moduleRef.get(ACCOUNT_STATUS_PORT, { strict: false }),
    ).toBeInstanceOf(PrismaAccountStatusPort);
    expect(moduleRef.get(AUDIT_PORT, { strict: false })).toBeDefined();
    expect(moduleRef.select(PaymentQueryModule)).toBeDefined();

    await moduleRef.close();
  });
});

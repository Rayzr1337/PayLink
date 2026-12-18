import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../src/prisma/prisma.service';

export const SYSTEM_USER_ID = '00000000-0000-4000-8000-000000000001';
const TEST_BILLER_ID = '00000000-0000-4000-8000-000000000021';
const TEST_SERVICE_ID = '00000000-0000-4000-8000-000000000031';

let phoneSequence = 1;

export function createTestPrisma(): PrismaService {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error('TEST_DATABASE_URL is required for integration tests');
  }
  process.env.DATABASE_URL = url;
  return new PrismaService();
}

export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    [
      'TRUNCATE TABLE',
      '"AuditLog"',
      '"LedgerEntry"',
      '"PaymentStatusHistory"',
      '"Commission"',
      '"Notification"',
      '"Payment"',
      '"Wallet"',
      '"User"',
      '"BillerService"',
      '"Biller"',
      '"FeeRule"',
      '"FeeTier"',
      '"LimitConfig"',
      '"ReconciliationDifference"',
      '"SettlementRecord"',
      '"ReconciliationReport"',
      'RESTART IDENTITY CASCADE',
    ].join(', '),
  );
}

export interface TestUser {
  userId: string;
  walletId: string;
  name: string;
  phone: string;
  role: string;
  verificationLevel: string;
}

export async function createUserWithWallet(
  prisma: PrismaService,
  overrides: {
    userId?: string;
    name?: string;
    phone?: string;
    email?: string | null;
    role?: 'CUSTOMER' | 'AGENT' | 'SUPPORT' | 'ADMIN';
    verificationLevel?: 'BASIC' | 'VERIFIED';
  } = {},
): Promise<TestUser> {
  const phone = overrides.phone ?? `010${String(phoneSequence++).padStart(8, '0')}`;
  const user = await prisma.user.create({
    data: {
      userId: overrides.userId ?? randomUUID(),
      name: overrides.name ?? 'Test User',
      phone,
      email: overrides.email ?? null,
      role: overrides.role ?? 'CUSTOMER',
      verificationLevel: overrides.verificationLevel ?? 'BASIC',
      wallet: { create: {} },
    },
    include: { wallet: true },
  });

  if (!user.wallet) {
    throw new Error('Wallet was not created for test user');
  }

  return {
    userId: user.userId,
    walletId: user.wallet.walletId,
    name: user.name,
    phone: user.phone,
    role: user.role,
    verificationLevel: user.verificationLevel,
  };
}

export async function createSystemUser(
  prisma: PrismaService,
): Promise<TestUser> {
  return createUserWithWallet(prisma, {
    userId: SYSTEM_USER_ID,
    name: 'PayLink System',
    phone: '0000000000',
    role: 'ADMIN',
  });
}

export async function createPaymentFixture(
  prisma: PrismaService,
  input: { userId: string; paymentId?: string; amount?: string },
): Promise<string> {
  await prisma.biller.upsert({
    where: { billerId: TEST_BILLER_ID },
    update: {},
    create: { billerId: TEST_BILLER_ID, name: 'Test Biller', active: true },
  });
  await prisma.billerService.upsert({
    where: { billerServiceId: TEST_SERVICE_ID },
    update: {},
    create: {
      billerServiceId: TEST_SERVICE_ID,
      billerId: TEST_BILLER_ID,
      name: 'Test Service',
      requiredInputFields: [],
      minAmount: '0.00',
      maxAmount: '100000.00',
      active: true,
    },
  });

  const paymentId = input.paymentId ?? randomUUID();
  await prisma.payment.create({
    data: {
      paymentId,
      userId: input.userId,
      billerServiceId: TEST_SERVICE_ID,
      idempotencyKey: `idem-${paymentId}`,
      reference: `PL-${paymentId}`,
      channel: 'APP',
      customerInputs: {},
      billAmount: input.amount ?? '100.00',
      serviceFee: '0.00',
      totalAmount: input.amount ?? '100.00',
    },
  });

  return paymentId;
}

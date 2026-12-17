import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import {
  FeeRuleType,
  UserRole,
  VerificationLevel,
} from '../generated/prisma/enums';

const SEED_IDS = {
  users: {
    system: '00000000-0000-4000-8000-000000000001',
    admin: '00000000-0000-4000-8000-000000000002',
    support: '00000000-0000-4000-8000-000000000003',
  },
  wallets: {
    system: '00000000-0000-4000-8000-000000000011',
    admin: '00000000-0000-4000-8000-000000000012',
    support: '00000000-0000-4000-8000-000000000013',
  },
  billers: {
    electroCo: '00000000-0000-4000-8000-000000000021',
    aquaCo: '00000000-0000-4000-8000-000000000022',
    topUpNet: '00000000-0000-4000-8000-000000000023',
    netCo: '00000000-0000-4000-8000-000000000024',
  },
  billerServices: {
    electricity: '00000000-0000-4000-8000-000000000031',
    water: '00000000-0000-4000-8000-000000000032',
    mobileTopUp: '00000000-0000-4000-8000-000000000033',
    internet: '00000000-0000-4000-8000-000000000034',
  },
  feeRules: {
    electroCo: '00000000-0000-4000-8000-000000000041',
    aquaCo: '00000000-0000-4000-8000-000000000042',
    topUpNet: '00000000-0000-4000-8000-000000000043',
    netCo: '00000000-0000-4000-8000-000000000044',
  },
  feeTiers: {
    netCoUpTo200: '00000000-0000-4000-8000-000000000051',
    netCoAbove200: '00000000-0000-4000-8000-000000000052',
  },
  limitConfigs: {
    basic: '00000000-0000-4000-8000-000000000061',
    verified: '00000000-0000-4000-8000-000000000062',
  },
} as const;

const RULE_START_UTC = new Date('1970-01-01T00:00:00.000Z');
const MIN_SINGLE_PAYMENT = '5.00';
const MAX_SINGLE_PAYMENT = '10000.00';

async function seed(prisma: PrismaClient): Promise<void> {
  // Development-only users. No credentials are stored; auth uses the x-user-id
  // header. Real names and phone numbers were not specified by the brief.
  const users = [
    {
      userId: SEED_IDS.users.system,
      name: 'PayLink System',
      phone: '0000000000',
      role: UserRole.ADMIN,
    },
    {
      userId: SEED_IDS.users.admin,
      name: 'Seed Admin',
      phone: '0000000001',
      role: UserRole.ADMIN,
    },
    {
      userId: SEED_IDS.users.support,
      name: 'Seed Support',
      phone: '0000000002',
      role: UserRole.SUPPORT,
    },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { userId: user.userId },
      update: {},
      create: {
        ...user,
        verificationLevel: VerificationLevel.BASIC,
      },
    });
  }

  const wallets = [
    { walletId: SEED_IDS.wallets.system, userId: SEED_IDS.users.system },
    { walletId: SEED_IDS.wallets.admin, userId: SEED_IDS.users.admin },
    { walletId: SEED_IDS.wallets.support, userId: SEED_IDS.users.support },
  ];

  for (const wallet of wallets) {
    await prisma.wallet.upsert({
      where: { userId: wallet.userId },
      update: {},
      create: wallet,
    });
  }

  const billers = [
    { billerId: SEED_IDS.billers.electroCo, name: 'ElectroCo' },
    { billerId: SEED_IDS.billers.aquaCo, name: 'AquaCo' },
    { billerId: SEED_IDS.billers.topUpNet, name: 'TopUpNet' },
    { billerId: SEED_IDS.billers.netCo, name: 'NetCo' },
  ];

  for (const biller of billers) {
    await prisma.biller.upsert({
      where: { billerId: biller.billerId },
      update: {},
      create: { ...biller, active: true },
    });
  }

  const services = [
    {
      billerServiceId: SEED_IDS.billerServices.electricity,
      billerId: SEED_IDS.billers.electroCo,
      name: 'Electricity',
      requiredInputFields: ['meterNumber'],
    },
    {
      billerServiceId: SEED_IDS.billerServices.water,
      billerId: SEED_IDS.billers.aquaCo,
      name: 'Water',
      requiredInputFields: ['AccountNo'],
    },
    {
      billerServiceId: SEED_IDS.billerServices.mobileTopUp,
      billerId: SEED_IDS.billers.topUpNet,
      name: 'Mobile top-up',
      requiredInputFields: ['phoneNumber'],
    },
    {
      billerServiceId: SEED_IDS.billerServices.internet,
      billerId: SEED_IDS.billers.netCo,
      name: 'Internet',
      requiredInputFields: [],
    },
  ];

  for (const service of services) {
    await prisma.billerService.upsert({
      where: { billerServiceId: service.billerServiceId },
      update: {},
      create: {
        ...service,
        minAmount: MIN_SINGLE_PAYMENT,
        maxAmount: MAX_SINGLE_PAYMENT,
        active: true,
      },
    });
  }

  const feeRules = [
    {
      feeRuleId: SEED_IDS.feeRules.electroCo,
      billerId: SEED_IDS.billers.electroCo,
      type: FeeRuleType.FIXED,
      value: '2.50',
      minFee: '0.00',
    },
    {
      feeRuleId: SEED_IDS.feeRules.aquaCo,
      billerId: SEED_IDS.billers.aquaCo,
      type: FeeRuleType.FIXED,
      value: '2.50',
      minFee: '0.00',
    },
    {
      feeRuleId: SEED_IDS.feeRules.topUpNet,
      billerId: SEED_IDS.billers.topUpNet,
      type: FeeRuleType.PERCENTAGE,
      value: '1.50',
      minFee: '1.00',
    },
    {
      feeRuleId: SEED_IDS.feeRules.netCo,
      billerId: SEED_IDS.billers.netCo,
      type: FeeRuleType.TIERED,
      value: '0.00',
      minFee: '0.00',
    },
  ];

  for (const rule of feeRules) {
    await prisma.feeRule.upsert({
      where: { feeRuleId: rule.feeRuleId },
      update: {},
      create: {
        ...rule,
        startAtUtc: RULE_START_UTC,
        endAtUtc: null,
      },
    });
  }

  const feeTiers = [
    {
      feeTierId: SEED_IDS.feeTiers.netCoUpTo200,
      feeRuleId: SEED_IDS.feeRules.netCo,
      upToAmount: '200.00',
      fee: '2.00',
    },
    {
      feeTierId: SEED_IDS.feeTiers.netCoAbove200,
      feeRuleId: SEED_IDS.feeRules.netCo,
      upToAmount: null,
      fee: '4.00',
    },
  ];

  for (const tier of feeTiers) {
    await prisma.feeTier.upsert({
      where: { feeTierId: tier.feeTierId },
      update: {},
      create: tier,
    });
  }

  const limitConfigs = [
    {
      limitConfigId: SEED_IDS.limitConfigs.basic,
      verificationLevel: VerificationLevel.BASIC,
      dailyLimit: '5000.00',
      minSinglePayment: MIN_SINGLE_PAYMENT,
      maxSinglePayment: MAX_SINGLE_PAYMENT,
    },
    {
      limitConfigId: SEED_IDS.limitConfigs.verified,
      verificationLevel: VerificationLevel.VERIFIED,
      dailyLimit: '30000.00',
      minSinglePayment: MIN_SINGLE_PAYMENT,
      maxSinglePayment: MAX_SINGLE_PAYMENT,
    },
  ];

  for (const config of limitConfigs) {
    await prisma.limitConfig.upsert({
      where: { verificationLevel: config.verificationLevel },
      update: {},
      create: config,
    });
  }
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not set');
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    await seed(prisma);
    console.log('Seed completed successfully.');
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exitCode = 1;
});

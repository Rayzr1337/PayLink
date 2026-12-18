import { MODULE_METADATA } from '@nestjs/common/constants';
import { ACCOUNT_STATUS_PORT } from './application/ports/account-status.port';
import { COMMISSION_PORT } from '../../shared/ports';
import { WalletService } from './application/wallet.service';
import { AccountsWalletModule } from './accounts-wallet.module';
import { PrismaAccountStatusPort } from './infrastructure/prisma-account-status.port';

describe('AccountsWalletModule', () => {
  it('exports commission credits through the audited wallet service', () => {
    const providers = Reflect.getMetadata(
      MODULE_METADATA.PROVIDERS,
      AccountsWalletModule,
    ) as Array<{
      provide?: unknown;
      useExisting?: unknown;
      useClass?: unknown;
    }>;
    const exports = Reflect.getMetadata(
      MODULE_METADATA.EXPORTS,
      AccountsWalletModule,
    ) as unknown[];

    expect(
      providers.find((provider) => provider.provide === COMMISSION_PORT)
        ?.useExisting,
    ).toBe(WalletService);
    expect(exports).toContain(COMMISSION_PORT);
    expect(
      providers.find((provider) => provider.provide === ACCOUNT_STATUS_PORT)
        ?.useClass,
    ).toBe(PrismaAccountStatusPort);
    expect(exports).toContain(ACCOUNT_STATUS_PORT);
  });
});

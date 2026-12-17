import { WalletBalances } from '../../domain/wallet/wallet-balances';
import { WalletOperationRequest } from '../../domain/wallet/wallet-operation';

export interface WalletPort {
  topUp(request: WalletOperationRequest): Promise<void>;

  hold(request: WalletOperationRequest): Promise<void>;

  releaseHold(request: WalletOperationRequest): Promise<void>;

  charge(request: WalletOperationRequest): Promise<void>;

  creditFeeIncome(request: WalletOperationRequest): Promise<void>;

  creditCommission(request: WalletOperationRequest): Promise<void>;

  refund(request: WalletOperationRequest): Promise<void>;

  getBalances(walletId: string): Promise<WalletBalances>;
}
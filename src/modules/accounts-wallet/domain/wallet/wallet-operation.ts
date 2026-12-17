export type WalletOperation =
  | 'TOP_UP'
  | 'HOLD'
  | 'HOLD_RELEASE'
  | 'CHARGE'
  | 'FEE_INCOME'
  | 'COMMISSION'
  | 'REFUND';

export interface WalletOperationRequest {
  walletId: string;
  amount: string;
  paymentId?: string;
}
import type { Money } from './money';

export type BillerOutcome =
  | 'CONFIRMED'
  | 'REFUSED'
  | 'ACCEPTED_ASYNC'
  | 'TIMEOUT';

export type StatusQueryOutcome =
  | 'CONFIRMED'
  | 'REFUSED'
  | 'NOT_FOUND'
  | 'PENDING';

export interface WalletPort {
  getBalances(userId: string): Promise<{ available: Money; held: Money }>;
  hold(input: {
    userId: string;
    paymentId: string;
    amount: Money;
  }): Promise<void>;
  releaseHold(paymentId: string): Promise<void>;
  charge(paymentId: string): Promise<void>;
  creditFeeIncome(paymentId: string, amount: Money): Promise<void>;
  creditCommission(input: {
    agentUserId: string;
    paymentId: string;
    amount: Money;
  }): Promise<void>;
  refund(input: {
    paymentId: string;
    amount: Money;
    approvedBy: string;
    reason: string;
  }): Promise<void>;
  topUp(input: {
    userId: string;
    amount: Money;
    source: 'CARD' | 'AGENT_CASH';
    actorId: string;
    idempotencyKey: string;
  }): Promise<void>;
}

export interface CatalogPort {
  getService(serviceId: string): Promise<{
    serviceId: string;
    billerCode: string;
    requiredFields: string[];
    minAmount: Money;
    maxAmount: Money;
    active: boolean;
  }>;
}

export interface FeePort {
  calculateFee(input: {
    billerCode: string;
    amount: Money;
    at: Date;
  }): Promise<Money>;
  calculateCommission(fee: Money): Promise<Money>;
  getLimits(verificationLevel: 'BASIC' | 'VERIFIED'): Promise<{
    daily: Money;
    minSingle: Money;
    maxSingle: Money;
  }>;
}

export interface FraudPort {
  check(input: {
    userId: string;
    billAmount: Money;
    fee: Money;
    at: Date;
  }): Promise<
    { passed: true } | { passed: false; rule: string; reason: string }
  >;
}

export interface PaymentQueryPort {
  countAttemptsSince(userId: string, since: Date): Promise<number>;
  sumSpentToday(userId: string, utcDayStart: Date): Promise<Money>;
}

export interface PaymentLookupRecord {
  readonly reference: string;
  readonly billerCode: string;
  readonly billAmount: Money;
  readonly status: string;
}

export interface UnknownPaymentRecord {
  readonly reference: string;
  readonly billAmount: Money;
}

export interface PaymentLookupPort {
  findByReference(reference: string): Promise<PaymentLookupRecord | null>;
  listUnknownByBillerAndDate(
    billerCode: string,
    date: string,
  ): Promise<UnknownPaymentRecord[]>;
}

export interface BillerLookupPort {
  findIdByCode(billerCode: string): Promise<string>;
}

export interface BillerGatewayPort {
  inquiry(input: {
    billerCode: string;
    fields: Record<string, string>;
  }): Promise<{ amountDue: Money }>;
  pay(input: {
    billerCode: string;
    reference: string;
    fields: Record<string, string>;
    amount: Money;
  }): Promise<{
    outcome: BillerOutcome;
    billerReference?: string;
    reason?: string;
  }>;
  queryStatus(input: {
    billerCode: string;
    reference: string;
  }): Promise<{ outcome: StatusQueryOutcome }>;
}

export interface PaymentResultPort {
  applyBillerResult(input: {
    reference: string;
    outcome: 'CONFIRMED' | 'REFUSED';
    source: 'CALLBACK' | 'RETRY' | 'SETTLEMENT';
    reason?: string;
  }): Promise<'APPLIED' | 'IGNORED_DUPLICATE'>;
}

export interface AuditPort {
  record(input: {
    actor: string;
    action: string;
    entityType: string;
    entityId: string;
    reason: string;
    at?: Date;
    details?: Record<string, unknown>;
  }): Promise<void>;
}

export interface AuditEntryView {
  id: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  reason: string;
  details?: Record<string, unknown>;
  at: string;
}

export interface AuditQueryPort {
  findByEntity(input: {
    entityType: string;
    entityId: string;
  }): Promise<AuditEntryView[]>;
}

export interface LedgerEntryView {
  id: string;
  walletId: string;
  type: string;
  availableDelta: string;
  heldDelta: string;
  paymentId?: string;
  createdAt: string;
}

export interface LedgerQueryPort {
  listEntriesByPayment(paymentId: string): Promise<LedgerEntryView[]>;
}

export interface CommissionPort {
  credit(input: {
    agentUserId: string;
    paymentId: string;
    amount: Money;
  }): Promise<void>;
}

export const WALLET_PORT = Symbol('WALLET_PORT');
export const CATALOG_PORT = Symbol('CATALOG_PORT');
export const FEE_PORT = Symbol('FEE_PORT');
export const FRAUD_PORT = Symbol('FRAUD_PORT');
export const PAYMENT_QUERY_PORT = Symbol('PAYMENT_QUERY_PORT');
export const PAYMENT_LOOKUP_PORT = Symbol('PAYMENT_LOOKUP_PORT');
export const BILLER_LOOKUP_PORT = Symbol('BILLER_LOOKUP_PORT');
export const BILLER_GATEWAY_PORT = Symbol('BILLER_GATEWAY_PORT');
export const PAYMENT_RESULT_PORT = Symbol('PAYMENT_RESULT_PORT');
export const AUDIT_PORT = Symbol('AUDIT_PORT');
export const AUDIT_QUERY_PORT = Symbol('AUDIT_QUERY_PORT');
export const LEDGER_QUERY_PORT = Symbol('LEDGER_QUERY_PORT');
export const COMMISSION_PORT = Symbol('COMMISSION_PORT');
export const EVENT_BUS_PORT = Symbol('EVENT_BUS_PORT');
export const CLOCK_PORT = Symbol('CLOCK_PORT');

export interface DomainEvent {
  type: string;
  occurredAt: string;
}

export interface PaymentCompleted extends DomainEvent {
  type: 'PaymentCompleted';
  paymentId: string;
  reference: string;
  userId: string;
  billAmount: string;
  fee: string;
  channel: 'APP' | 'AGENT_TERMINAL';
  reason?: string;
}

export interface PaymentFailed extends DomainEvent {
  type: 'PaymentFailed';
  paymentId: string;
  reference: string;
  userId: string;
  billAmount: string;
  fee: string;
  channel: 'APP' | 'AGENT_TERMINAL';
  reason?: string;
}

export interface PaymentRefunded extends DomainEvent {
  type: 'PaymentRefunded';
  paymentId: string;
  reference: string;
  userId: string;
  billAmount: string;
  fee: string;
  channel: 'APP' | 'AGENT_TERMINAL';
  reason?: string;
}

export interface SettlementFileReceived extends DomainEvent {
  type: 'SettlementFileReceived';
  settlementId: string;
  billerCode: string;
  date: string;
}

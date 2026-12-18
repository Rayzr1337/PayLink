import { Money } from '../../../shared/money';
import { PaymentState } from './payment-state';
import { PaymentStatus } from './payment-status';

export interface PaymentHistoryEntry {
  readonly from: PaymentStatus;
  readonly to: PaymentStatus;
  readonly reason: string;
  readonly at: Date;
}

export interface PaymentInput {
  id: string;
  reference: string;
  userId: string;
  agentUserId?: string;
  serviceId: string;
  billerCode: string;
  channel: 'APP' | 'AGENT_TERMINAL';
  idempotencyKey: string;
  requestHash: string;
  billAmount: Money;
  fee: Money;
  customerInputs: Record<string, string>;
  status?: PaymentStatus;
  billerReference?: string;
  createdAt: Date;
}

export class Payment {
  readonly id: string;
  readonly reference: string;
  readonly userId: string;
  readonly agentUserId?: string;
  readonly serviceId: string;
  readonly billerCode: string;
  readonly channel: 'APP' | 'AGENT_TERMINAL';
  readonly idempotencyKey: string;
  readonly requestHash: string;
  readonly billAmount: Money;
  readonly fee: Money;
  readonly customerInputs: Record<string, string>;
  readonly createdAt: Date;

  private currentStatus: PaymentStatus;
  private currentBillerReference?: string;
  private readonly historyEntries: PaymentHistoryEntry[] = [];
  private persistedHistoryCount = 0;

  constructor(input: PaymentInput) {
    this.id = input.id;
    this.reference = input.reference;
    this.userId = input.userId;
    this.agentUserId = input.agentUserId;
    this.serviceId = input.serviceId;
    this.billerCode = input.billerCode;
    this.channel = input.channel;
    this.idempotencyKey = input.idempotencyKey;
    this.requestHash = input.requestHash;
    this.billAmount = input.billAmount;
    this.fee = input.fee;
    this.customerInputs = { ...input.customerInputs };
    this.currentStatus = input.status ?? PaymentStatus.INITIATED;
    this.currentBillerReference = input.billerReference;
    this.createdAt = new Date(input.createdAt.getTime());
  }

  get status(): PaymentStatus {
    return this.currentStatus;
  }

  get billerReference(): string | undefined {
    return this.currentBillerReference;
  }

  get history(): PaymentHistoryEntry[] {
    return this.historyEntries.map((entry) => this.copyHistoryEntry(entry));
  }

  get pendingHistory(): PaymentHistoryEntry[] {
    return this.historyEntries
      .slice(this.persistedHistoryCount)
      .map((entry) => this.copyHistoryEntry(entry));
  }

  get previousStatus(): PaymentStatus | null {
    const latest = this.historyEntries[this.historyEntries.length - 1];
    return latest ? latest.from : null;
  }

  total(): Money {
    return this.billAmount.add(this.fee);
  }

  isFinal(): boolean {
    return PaymentState.forStatus(this.currentStatus).isFinal;
  }

  transitionTo(next: PaymentStatus, reason: string): void {
    const normalizedReason = reason.trim();
    if (normalizedReason.length === 0) {
      throw new Error('Transition reason is required');
    }

    const state = PaymentState.forStatus(this.currentStatus);
    state.assertCanTransitionTo(next);

    this.historyEntries.push({
      from: this.currentStatus,
      to: next,
      reason: normalizedReason,
      at: new Date(),
    });
    this.currentStatus = next;
  }

  markHistoryPersisted(): void {
    this.persistedHistoryCount = this.historyEntries.length;
  }

  setBillerReference(billerReference: string | undefined): void {
    this.currentBillerReference = billerReference;
  }

  clone(): Payment {
    const copy = new Payment({
      id: this.id,
      reference: this.reference,
      userId: this.userId,
      agentUserId: this.agentUserId,
      serviceId: this.serviceId,
      billerCode: this.billerCode,
      channel: this.channel,
      idempotencyKey: this.idempotencyKey,
      requestHash: this.requestHash,
      billAmount: this.billAmount,
      fee: this.fee,
      customerInputs: this.customerInputs,
      status: this.currentStatus,
      billerReference: this.currentBillerReference,
      createdAt: this.createdAt,
    });
    copy.historyEntries.push(
      ...this.historyEntries.map((entry) =>
        this.copyHistoryEntry(entry),
      ),
    );
    copy.persistedHistoryCount = this.persistedHistoryCount;
    return copy;
  }

  static restore(input: {
    id: string;
    reference: string;
    userId: string;
    agentUserId?: string;
    serviceId: string;
    billerCode: string;
    channel: 'APP' | 'AGENT_TERMINAL';
    idempotencyKey: string;
    requestHash: string;
    billAmount: Money;
    fee: Money;
    customerInputs: Record<string, string>;
    status: PaymentStatus;
    billerReference?: string;
    createdAt: Date;
    history: Array<{
      from: PaymentStatus;
      to: PaymentStatus;
      reason: string;
      at: Date;
    }>;
  }): Payment {
    const payment = new Payment({
      id: input.id,
      reference: input.reference,
      userId: input.userId,
      agentUserId: input.agentUserId,
      serviceId: input.serviceId,
      billerCode: input.billerCode,
      channel: input.channel,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      billAmount: input.billAmount,
      fee: input.fee,
      customerInputs: input.customerInputs,
      status: input.status,
      billerReference: input.billerReference,
      createdAt: input.createdAt,
    });
    for (const entry of input.history) {
      payment.historyEntries.push({
        from: entry.from,
        to: entry.to,
        reason: entry.reason,
        at: new Date(entry.at.getTime()),
      });
    }
    payment.currentStatus = input.status;
    payment.markHistoryPersisted();
    return payment;
  }

  private copyHistoryEntry(
    entry: PaymentHistoryEntry,
  ): PaymentHistoryEntry {
    return {
      from: entry.from,
      to: entry.to,
      reason: entry.reason,
      at: new Date(entry.at.getTime()),
    };
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { EventBusPort } from '../../../shared/event-bus';
import {
  BusinessRuleError,
  IdempotencyConflictError,
  InsufficientFundsError,
  NotFoundError,
} from '../../../shared/errors';
import type {
  PaymentCompleted,
  PaymentFailed,
} from '../../../shared/events';
import type { Money } from '../../../shared/money';
import {
  AUDIT_PORT,
  BILLER_GATEWAY_PORT,
  CATALOG_PORT,
  CLOCK_PORT,
  COMMISSION_PORT,
  EVENT_BUS_PORT,
  FEE_PORT,
  FRAUD_PORT,
  WALLET_PORT,
  type AuditPort,
  type BillerGatewayPort,
  type BillerOutcome,
  type CatalogPort,
  type CommissionPort,
  type FeePort,
  type FraudPort,
  type PaymentResultPort,
  type WalletPort,
} from '../../../shared/ports';
import type { ClockPort } from '../../../shared/clock';
import { Payment } from '../domain/payment';
import { PaymentStatus } from '../domain/payment-status';
import {
  ConcurrentTransitionError,
  DuplicatePaymentError,
  PAYMENT_REPOSITORY,
  type PaymentRepository,
} from './payment-repository';

export interface PayCommand {
  userId: string;
  serviceId: string;
  customerInputs: Record<string, string>;
  billAmount: Money;
  channel: 'APP' | 'AGENT_TERMINAL';
  agentUserId?: string;
  idempotencyKey: string;
}

export interface PaymentResult {
  reference: string;
  status: PaymentStatus;
  message: string;
  billAmount: string;
  fee: string;
  total: string;
}

interface ServiceAction {
  applied: boolean;
  result: PaymentResult;
}

type CatalogService = Awaited<ReturnType<CatalogPort['getService']>>;

@Injectable()
export class PaymentService implements PaymentResultPort {
  constructor(
    @Inject(PAYMENT_REPOSITORY)
    private readonly repository: PaymentRepository,
    @Inject(CATALOG_PORT)
    private readonly catalog: CatalogPort,
    @Inject(FEE_PORT)
    private readonly fee: FeePort,
    @Inject(FRAUD_PORT)
    private readonly fraud: FraudPort,
    @Inject(WALLET_PORT)
    private readonly wallet: WalletPort,
    @Inject(BILLER_GATEWAY_PORT)
    private readonly biller: BillerGatewayPort,
    @Inject(COMMISSION_PORT)
    private readonly commission: CommissionPort,
    @Inject(EVENT_BUS_PORT)
    private readonly events: EventBusPort,
    @Inject(AUDIT_PORT)
    private readonly audit: AuditPort,
    @Inject(CLOCK_PORT)
    private readonly clock: ClockPort,
  ) {}

  async pay(command: PayCommand): Promise<PaymentResult> {
    const requestHash = this.hashRequest(command);
    const existing = await this.repository.findByIdempotency(
      command.userId,
      command.idempotencyKey,
    );
    if (existing) {
      return this.resolveExisting(existing, requestHash);
    }

    const service = await this.catalog.getService(command.serviceId);
    if (!service.active) {
      throw new BusinessRuleError(
        'SERVICE_INACTIVE',
        `Service ${service.serviceId} is inactive`,
      );
    }

    const now = this.clock.now();
    const fee = await this.fee.calculateFee({
      billerCode: service.billerCode,
      amount: command.billAmount,
      at: now,
    });
    const reference = await this.generateReference();
    const payment = new Payment({
      id: randomUUID(),
      reference,
      userId: command.userId,
      agentUserId: command.agentUserId,
      serviceId: command.serviceId,
      billerCode: service.billerCode,
      channel: command.channel,
      idempotencyKey: command.idempotencyKey,
      requestHash,
      billAmount: command.billAmount,
      fee,
      customerInputs: command.customerInputs,
      status: PaymentStatus.INITIATED,
      createdAt: now,
    });

    try {
      await this.repository.create(payment);
    } catch (error: unknown) {
      if (error instanceof DuplicatePaymentError) {
        const stored = await this.repository.findByIdempotency(
          command.userId,
          command.idempotencyKey,
        );
        if (!stored) {
          throw error;
        }
        return this.resolveExisting(stored, requestHash);
      }
      throw error;
    }

    const validationFailure = this.validatePayment(service, command);
    if (validationFailure) {
      return this.reject(payment, validationFailure);
    }

    const fraudResult = await this.fraud.check({
      userId: command.userId,
      billAmount: command.billAmount,
      fee,
      at: this.clock.now(),
    });
    if (!fraudResult.passed) {
      return this.reject(payment, fraudResult.reason);
    }

    try {
      await this.wallet.hold({
        userId: command.userId,
        paymentId: payment.id,
        amount: payment.total(),
      });
    } catch (error: unknown) {
      if (error instanceof InsufficientFundsError) {
        return this.reject(payment, 'Insufficient available balance');
      }
      throw error;
    }

    const heldRace = await this.transitionAndSave(
      payment,
      PaymentStatus.FUNDS_HELD,
      'Funds held',
      PaymentStatus.INITIATED,
    );
    if (heldRace) {
      return this.toResult(heldRace);
    }

    const sentRace = await this.transitionAndSave(
      payment,
      PaymentStatus.SENT_TO_BILLER,
      'Sent to biller',
      PaymentStatus.FUNDS_HELD,
    );
    if (sentRace) {
      return this.toResult(sentRace);
    }

    const { outcome, reason } = await this.submitToBiller(
      payment,
      service.billerCode,
    );

    switch (outcome) {
      case 'CONFIRMED': {
        const completion = await this.complete(
          payment,
          PaymentStatus.SENT_TO_BILLER,
        );
        return completion.result;
      }
      case 'REFUSED': {
        const failure = await this.fail(
          payment,
          reason ?? 'Biller refused the payment',
          PaymentStatus.SENT_TO_BILLER,
        );
        return failure.result;
      }
      case 'TIMEOUT': {
        const unknownRace = await this.transitionAndSave(
          payment,
          PaymentStatus.UNKNOWN,
          'Biller timed out',
          PaymentStatus.SENT_TO_BILLER,
        );
        if (unknownRace) {
          return this.toResult(unknownRace);
        }
        return this.toResult(payment, 'Payment is being processed');
      }
      case 'ACCEPTED_ASYNC':
        return this.toResult(payment, 'Payment is being processed');
    }
  }

  async applyBillerResult(
    input: Parameters<PaymentResultPort['applyBillerResult']>[0],
  ): Promise<'APPLIED' | 'IGNORED_DUPLICATE'> {
    const payment = await this.repository.findByReference(input.reference);
    if (!payment) {
      throw new NotFoundError(
        `Payment not found for reference ${input.reference}`,
      );
    }

    if (
      payment.status !== PaymentStatus.SENT_TO_BILLER &&
      payment.status !== PaymentStatus.UNKNOWN
    ) {
      await this.auditDuplicate(payment, input);
      return 'IGNORED_DUPLICATE';
    }

    const action =
      input.outcome === 'CONFIRMED'
        ? await this.complete(payment, payment.status)
        : await this.fail(
            payment,
            input.reason ?? 'Biller refused the payment',
            payment.status,
          );

    if (!action.applied) {
      await this.auditDuplicate(payment, input);
      return 'IGNORED_DUPLICATE';
    }
    return 'APPLIED';
  }

  async getByReference(reference: string): Promise<PaymentResult> {
    const payment = await this.repository.findByReference(reference);
    if (!payment) {
      throw new NotFoundError(
        `Payment not found for reference ${reference}`,
      );
    }
    return this.toResult(payment);
  }

  private resolveExisting(
    existing: Payment,
    requestHash: string,
  ): PaymentResult {
    if (existing.requestHash !== requestHash) {
      throw new IdempotencyConflictError();
    }
    return this.toResult(existing);
  }

  private hashRequest(command: PayCommand): string {
    const sortedInputs = Object.keys(command.customerInputs)
      .sort()
      .map((key) => [key, command.customerInputs[key]]);
    return createHash('sha256')
      .update(
        JSON.stringify({
          serviceId: command.serviceId,
          customerInputs: sortedInputs,
          billAmount: command.billAmount.toString(),
        }),
      )
      .digest('hex');
  }

  private validatePayment(
    service: CatalogService,
    command: PayCommand,
  ): string | null {
    const missingFields = service.requiredFields.filter((field) => {
      const value = command.customerInputs[field];
      return typeof value !== 'string' || value.trim().length === 0;
    });
    if (missingFields.length > 0) {
      return `Missing required customer input: ${missingFields.join(', ')}`;
    }
    if (command.billAmount.isLessThan(service.minAmount)) {
      return `Bill amount is below the minimum of ${service.minAmount.toString()}`;
    }
    if (command.billAmount.isGreaterThan(service.maxAmount)) {
      return `Bill amount exceeds the maximum of ${service.maxAmount.toString()}`;
    }
    return null;
  }

  private async generateReference(): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const now = this.clock.now();
      const year = now.getUTCFullYear().toString().padStart(4, '0');
      const month = (now.getUTCMonth() + 1).toString().padStart(2, '0');
      const day = now.getUTCDate().toString().padStart(2, '0');
      const suffix = randomBytes(4).toString('hex').toUpperCase();
      const reference = `PL-${year}${month}${day}-${suffix}`;
      const existing =
        await this.repository.findByReference(reference);
      if (!existing) {
        return reference;
      }
    }
    throw new Error('Unable to generate a unique payment reference');
  }

  private async submitToBiller(
    payment: Payment,
    billerCode: string,
  ): Promise<{ outcome: BillerOutcome; reason?: string }> {
    try {
      const response = await this.biller.pay({
        billerCode,
        reference: payment.reference,
        fields: payment.customerInputs,
        amount: payment.billAmount,
      });
      payment.setBillerReference(response.billerReference);
      return { outcome: response.outcome, reason: response.reason };
    } catch {
      return { outcome: 'TIMEOUT' };
    }
  }

  private async reject(
    payment: Payment,
    reason: string,
  ): Promise<PaymentResult> {
    const race = await this.transitionAndSave(
      payment,
      PaymentStatus.REJECTED,
      reason,
      PaymentStatus.INITIATED,
    );
    if (race) {
      return this.toResult(race);
    }
    return this.toResult(payment, reason);
  }

  private async complete(
    payment: Payment,
    expectedStatus: PaymentStatus,
  ): Promise<ServiceAction> {
    const race = await this.transitionAndSave(
      payment,
      PaymentStatus.COMPLETED,
      'Biller confirmed payment',
      expectedStatus,
    );
    if (race) {
      return { applied: false, result: this.toResult(race) };
    }

    await this.wallet.charge(payment.id);
    await this.wallet.creditFeeIncome(payment.id, payment.fee);
    if (
      payment.channel === 'AGENT_TERMINAL' &&
      payment.agentUserId
    ) {
      const amount = await this.fee.calculateCommission(payment.fee);
      await this.commission.credit({
        agentUserId: payment.agentUserId,
        paymentId: payment.id,
        amount,
      });
    }
    await this.publishCompleted(payment);
    return {
      applied: true,
      result: this.toResult(payment, 'Payment completed'),
    };
  }

  private async fail(
    payment: Payment,
    reason: string,
    expectedStatus: PaymentStatus,
  ): Promise<ServiceAction> {
    const failedRace = await this.transitionAndSave(
      payment,
      PaymentStatus.FAILED,
      reason,
      expectedStatus,
    );
    if (failedRace) {
      return { applied: false, result: this.toResult(failedRace) };
    }

    await this.wallet.releaseHold(payment.id);

    const refundedRace = await this.transitionAndSave(
      payment,
      PaymentStatus.REFUNDED,
      'Hold released after biller refusal',
      PaymentStatus.FAILED,
    );
    if (refundedRace) {
      return { applied: false, result: this.toResult(refundedRace) };
    }

    await this.publishFailed(payment, reason);
    return {
      applied: true,
      result: this.toResult(payment, reason),
    };
  }

  private async transitionAndSave(
    payment: Payment,
    nextStatus: PaymentStatus,
    reason: string,
    expectedStatus: PaymentStatus,
  ): Promise<Payment | null> {
    payment.transitionTo(nextStatus, reason);
    try {
      await this.repository.save(payment, expectedStatus);
      return null;
    } catch (error: unknown) {
      if (error instanceof ConcurrentTransitionError) {
        const stored = await this.repository.findByReference(
          payment.reference,
        );
        if (!stored) {
          throw error;
        }
        return stored;
      }
      throw error;
    }
  }

  private async publishCompleted(payment: Payment): Promise<void> {
    const event: PaymentCompleted = {
      type: 'PaymentCompleted',
      ...this.eventFields(payment),
    };
    await this.events.publish(event);
  }

  private async publishFailed(
    payment: Payment,
    reason: string,
  ): Promise<void> {
    const event: PaymentFailed = {
      type: 'PaymentFailed',
      ...this.eventFields(payment),
      reason,
    };
    await this.events.publish(event);
  }

  private eventFields(payment: Payment) {
    return {
      paymentId: payment.id,
      reference: payment.reference,
      userId: payment.userId,
      billAmount: payment.billAmount.toString(),
      fee: payment.fee.toString(),
      channel: payment.channel,
      occurredAt: this.clock.now().toISOString(),
    };
  }

  private async auditDuplicate(
    payment: Payment,
    input: Parameters<PaymentResultPort['applyBillerResult']>[0],
  ): Promise<void> {
    await this.audit.record({
      actor: 'system',
      action: 'DUPLICATE_RESULT_IGNORED',
      entityType: 'Payment',
      entityId: payment.id,
      reason:
        'Biller result ignored because the payment is already resolved or not awaiting a biller result',
      at: this.clock.now(),
      details: {
        reference: payment.reference,
        outcome: input.outcome,
        source: input.source,
      },
    });
  }

  private toResult(
    payment: Payment,
    message?: string,
  ): PaymentResult {
    return {
      reference: payment.reference,
      status: payment.status,
      message: message ?? this.defaultMessage(payment),
      billAmount: payment.billAmount.toString(),
      fee: payment.fee.toString(),
      total: payment.total().toString(),
    };
  }

  private defaultMessage(payment: Payment): string {
    switch (payment.status) {
      case PaymentStatus.COMPLETED:
        return 'Payment completed';
      case PaymentStatus.REJECTED:
        return payment.history.at(-1)?.reason ?? 'Payment rejected';
      case PaymentStatus.REFUNDED:
        return payment.history.at(-1)?.reason ?? 'Payment refunded';
      case PaymentStatus.FAILED:
        return payment.history.at(-1)?.reason ?? 'Payment failed';
      case PaymentStatus.UNKNOWN:
        return 'Payment is being processed';
      case PaymentStatus.SENT_TO_BILLER:
        return 'Payment is being processed';
      case PaymentStatus.FUNDS_HELD:
        return 'Funds held';
      case PaymentStatus.INITIATED:
        return 'Payment initiated';
      default:
        return 'Payment pending';
    }
  }
}

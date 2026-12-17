import { Money } from '../money';
import type {
  BillerGatewayPort,
  StatusQueryOutcome,
} from '../ports';

export type InquiryInput = Parameters<BillerGatewayPort['inquiry']>[0];
export type InquiryResult = Awaited<ReturnType<BillerGatewayPort['inquiry']>>;
export type PayInput = Parameters<BillerGatewayPort['pay']>[0];
export type PayResult = Awaited<ReturnType<BillerGatewayPort['pay']>>;
export type StatusQueryInput = Parameters<BillerGatewayPort['queryStatus']>[0];
export type StatusQueryResult = Awaited<
  ReturnType<BillerGatewayPort['queryStatus']>
>;

export interface FakeBillerGatewayOptions {
  inquiryAmounts?: Money[];
  payResults?: PayResult[];
  statusResults?: StatusQueryResult[];
  defaultInquiryAmount?: Money;
  defaultPayResult?: PayResult;
  defaultStatusResult?: StatusQueryResult;
}

export class FakeBillerGateway implements BillerGatewayPort {
  private readonly inquiryQueue: Money[] = [];
  private readonly payQueue: PayResult[] = [];
  private readonly statusQueue: StatusQueryResult[] = [];
  private readonly inquiryLog: InquiryInput[] = [];
  private readonly payLog: PayInput[] = [];
  private readonly statusLog: StatusQueryInput[] = [];
  private readonly defaultInquiryAmount: Money;
  private readonly defaultPayResult: PayResult;
  private readonly defaultStatusResult: StatusQueryResult;

  constructor(options: FakeBillerGatewayOptions = {}) {
    this.defaultInquiryAmount =
      options.defaultInquiryAmount ?? Money.of('100.00');
    this.defaultPayResult =
      options.defaultPayResult ?? { outcome: 'CONFIRMED' };
    this.defaultStatusResult =
      options.defaultStatusResult ?? { outcome: 'PENDING' };
    this.inquiryQueue.push(...(options.inquiryAmounts ?? []));
    this.payQueue.push(...(options.payResults ?? []));
    this.statusQueue.push(...(options.statusResults ?? []));
  }

  scriptInquiry(amountDue: Money): void {
    this.inquiryQueue.push(amountDue);
  }

  scriptPay(result: PayResult): void {
    this.payQueue.push({ ...result });
  }

  scriptQueryStatus(
    result: StatusQueryOutcome | StatusQueryResult,
  ): void {
    this.statusQueue.push(
      typeof result === 'string' ? { outcome: result } : { ...result },
    );
  }

  async inquiry(input: InquiryInput): Promise<InquiryResult> {
    this.inquiryLog.push({ ...input, fields: { ...input.fields } });
    const amountDue = this.inquiryQueue.shift() ?? this.defaultInquiryAmount;
    return { amountDue };
  }

  async pay(input: PayInput): Promise<PayResult> {
    this.payLog.push({ ...input, fields: { ...input.fields } });
    const result = this.payQueue.shift() ?? this.defaultPayResult;
    return { ...result };
  }

  async queryStatus(input: StatusQueryInput): Promise<StatusQueryResult> {
    this.statusLog.push({ ...input });
    const result = this.statusQueue.shift() ?? this.defaultStatusResult;
    return { ...result };
  }

  get inquiryCalls(): InquiryInput[] {
    return this.inquiryLog.map((call) => ({
      ...call,
      fields: { ...call.fields },
    }));
  }

  get payCalls(): PayInput[] {
    return this.payLog.map((call) => ({
      ...call,
      fields: { ...call.fields },
    }));
  }

  get statusCalls(): StatusQueryInput[] {
    return this.statusLog.map((call) => ({ ...call }));
  }
}

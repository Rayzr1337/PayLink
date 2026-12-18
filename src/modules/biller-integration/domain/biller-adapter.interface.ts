import type {
  BillerOutcome,
  Money,
  StatusQueryOutcome,
} from '../../../shared';

export interface HttpRequest {
  url: string;
  method: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

export interface HttpResponse {
  status: number;
  ok: boolean;
  bodyText: string;
}

export class HttpTimeoutError extends Error {
  constructor(
    readonly url: string,
    readonly timeoutMs: number,
  ) {
    super(`Request to ${url} timed out after ${timeoutMs}ms`);
    this.name = 'HttpTimeoutError';
  }
}

export interface BillerHttpClient {
  request(req: HttpRequest): Promise<HttpResponse>;
}

export interface BillerInquiryInput {
  fields: Record<string, string>;
}

export interface BillerPayInput {
  reference: string;
  fields: Record<string, string>;
  amount: Money;
}

export interface BillerPayResult {
  outcome: BillerOutcome;
  billerReference?: string;
  reason?: string;
}

export interface BillerStatusQueryInput {
  reference: string;
}

export interface BillerStatusQueryResult {
  outcome: StatusQueryOutcome;
}

export interface BillerAdapter {
  readonly billerCode: string;
  inquiry(input: BillerInquiryInput): Promise<{ amountDue: Money }>;
  pay(input: BillerPayInput): Promise<BillerPayResult>;
  queryStatus(input: BillerStatusQueryInput): Promise<BillerStatusQueryResult>;
}

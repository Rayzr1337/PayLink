import type { SmsProviderPort } from '../domain/provider-ports';

export type SmsProviderMode = 'succeed' | 'fail' | 'failThenSucceed' | 'unavailable';

export interface FakeSmsProviderOptions {
  mode?: SmsProviderMode;
  failUntil?: number;
  messages?: Array<{ to: string; message: string }>;
}

export class FakeSmsProvider implements SmsProviderPort {
  mode: SmsProviderMode;
  failUntil: number;
  attempts = 0;
  readonly messages: Array<{ to: string; message: string }> = [];
  readonly errors: Array<Error> = [];

  constructor(options: FakeSmsProviderOptions = {}) {
    this.mode = options.mode ?? 'succeed';
    this.failUntil = options.failUntil ?? 0;
  }

  async send(input: { to: string; message: string }): Promise<void> {
    this.attempts += 1;
    this.messages.push(input);

    if (this.mode === 'unavailable') {
      throw new Error('SMS provider unavailable');
    }

    if (this.mode === 'fail') {
      throw new Error('SMS delivery failed');
    }

    if (this.mode === 'failThenSucceed' && this.attempts <= this.failUntil) {
      throw new Error('SMS delivery failed');
    }
  }
}

import type { PushProviderPort } from '../domain/provider-ports';

export type PushProviderMode = 'succeed' | 'fail' | 'failThenSucceed' | 'unavailable';

export interface FakePushProviderOptions {
  mode?: PushProviderMode;
  failUntil?: number;
  notifications?: Array<{ userId: string; title: string; body: string }>;
}

export class FakePushProvider implements PushProviderPort {
  mode: PushProviderMode;
  failUntil: number;
  attempts = 0;
  readonly notifications: Array<{ userId: string; title: string; body: string }> = [];
  readonly errors: Array<Error> = [];

  constructor(options: FakePushProviderOptions = {}) {
    this.mode = options.mode ?? 'succeed';
    this.failUntil = options.failUntil ?? 0;
  }

  async send(input: { userId: string; title: string; body: string }): Promise<void> {
    this.attempts += 1;
    this.notifications.push(input);

    if (this.mode === 'unavailable') {
      throw new Error('Push provider unavailable');
    }

    if (this.mode === 'fail') {
      throw new Error('Push delivery failed');
    }

    if (this.mode === 'failThenSucceed' && this.attempts <= this.failUntil) {
      throw new Error('Push delivery failed');
    }
  }
}

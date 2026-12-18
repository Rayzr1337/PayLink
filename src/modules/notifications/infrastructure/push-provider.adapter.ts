import { Injectable, Logger } from '@nestjs/common';
import type { PushProviderPort } from '../domain/provider-ports';

@Injectable()
export class PushProviderAdapter implements PushProviderPort {
  private readonly logger = new Logger(PushProviderAdapter.name);

  async send(input: {
    userId: string;
    title: string;
    body: string;
  }): Promise<void> {
    this.logger.log(`PUSH to ${input.userId} [${input.title}]: ${input.body}`);
  }
}

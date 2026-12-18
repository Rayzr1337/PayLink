import { Injectable, Logger } from '@nestjs/common';
import type { SmsProviderPort } from '../domain/provider-ports';

@Injectable()
export class SmsProviderAdapter implements SmsProviderPort {
  private readonly logger = new Logger(SmsProviderAdapter.name);

  async send(input: {
    to: string;
    message: string;
  }): Promise<void> {
    this.logger.log(`SMS to ${input.to}: ${input.message}`);
  }
}

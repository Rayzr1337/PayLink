import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Optional,
  Post,
} from '@nestjs/common';
import {
  PAYMENT_RESULT_PORT,
  type PaymentResultPort,
} from '../../../shared';

export interface TopUpNetCallbackBody {
  reference?: unknown;
  status?: unknown;
  reason?: unknown;
}

@Controller('callbacks')
export class CallbacksController {
  private readonly logger = new Logger(CallbacksController.name);

  constructor(
    @Optional()
    @Inject(PAYMENT_RESULT_PORT)
    private readonly paymentResult?: PaymentResultPort,
  ) {}

  @Post('topupnet')
  @HttpCode(HttpStatus.OK)
  async handleTopUpNetCallback(
    @Body() body: TopUpNetCallbackBody,
  ): Promise<{ received: true; outcome: 'CONFIRMED' | 'REFUSED'; status: string }> {
    const reference =
      typeof body?.reference === 'string' ? body.reference.trim() : '';
    const status = typeof body?.status === 'string' ? body.status.trim() : '';

    if (!reference || (status !== 'success' && status !== 'failed')) {
      throw new BadRequestException(
        'reference and status ("success" | "failed") are required',
      );
    }

    const outcome = status === 'success' ? 'CONFIRMED' : 'REFUSED';
    const reason =
      typeof body.reason === 'string' && body.reason.trim().length > 0
        ? body.reason.trim()
        : undefined;

    if (!this.paymentResult) {
      this.logger.warn(
        `PAYMENT_RESULT_PORT not wired yet; received TopUpNet callback for ${reference} (${outcome})`,
      );
      return { received: true, outcome, status: 'PORT_NOT_WIRED' };
    }

    const applyStatus = await this.paymentResult.applyBillerResult({
      reference,
      outcome,
      source: 'CALLBACK',
      ...(outcome === 'REFUSED'
        ? { reason: reason ?? 'TopUpNet callback reported failure' }
        : {}),
    });

    if (applyStatus === 'IGNORED_DUPLICATE') {
      this.logger.log(
        `Ignored duplicate TopUpNet callback for reference ${reference}`,
      );
    }

    return { received: true, outcome, status: applyStatus };
  }
}

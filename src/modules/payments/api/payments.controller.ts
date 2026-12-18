import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  AuthGuard,
} from '../../accounts-wallet/api/auth/auth.guard';
import {
  CurrentUser,
} from '../../accounts-wallet/api/auth/current-user.decorator';
import {
  Roles,
} from '../../accounts-wallet/api/auth/roles.decorator';
import {
  RolesGuard,
} from '../../accounts-wallet/api/auth/roles.guard';
import type { UserRecord } from '../../accounts-wallet/application/ports/user-repository.port';
import { ForbiddenError } from '../../../shared/errors';
import { Money } from '../../../shared/money';
import { CreatePaymentDto } from './create-payment.dto';
import { InquiryPaymentDto } from './inquiry-payment.dto';
import { RefundRequestDto } from './refund-request.dto';
import { PaymentService } from '../application/payment-service';

function assertCustomerInputs(
  value: unknown,
): asserts value is Record<string, string> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    Object.values(value).some((item) => typeof item !== 'string')
  ) {
    throw new BadRequestException('customerInputs must map fields to strings');
  }
}

interface ParsedCreatePayment {
  serviceId: string;
  customerInputs: Record<string, string>;
  billAmount: Money;
  onBehalfOfUserId?: string;
}

function parseCreatePaymentBody(
  body: CreatePaymentDto | undefined,
): ParsedCreatePayment {
  const customerInputs = body?.customerInputs;
  assertCustomerInputs(customerInputs);
  if (typeof body?.serviceId !== 'string' || body.serviceId.trim() === '') {
    throw new BadRequestException('serviceId is required');
  }
  if (typeof body.billAmount !== 'string') {
    throw new BadRequestException('billAmount must be a decimal string');
  }
  if (
    body.onBehalfOfUserId !== undefined &&
    (typeof body.onBehalfOfUserId !== 'string' ||
      body.onBehalfOfUserId.trim() === '')
  ) {
    throw new BadRequestException('onBehalfOfUserId must be a non-empty string');
  }

  let billAmount: Money;
  try {
    billAmount = Money.of(body.billAmount);
  } catch {
    throw new BadRequestException('billAmount must be a valid amount');
  }
  return {
    serviceId: body.serviceId,
    customerInputs,
    billAmount,
    ...(body.onBehalfOfUserId
      ? { onBehalfOfUserId: body.onBehalfOfUserId }
      : {}),
  };
}

@ApiTags('payments')
@ApiHeader({ name: 'x-user-id', required: true })
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class PaymentsController {
  constructor(private readonly payments: PaymentService) {}

  @Post('payments/inquiry')
  @HttpCode(HttpStatus.OK)
  async inquiry(@Body() body: InquiryPaymentDto) {
    assertCustomerInputs(body?.customerInputs);
    if (typeof body.serviceId !== 'string' || body.serviceId.trim() === '') {
      throw new BadRequestException('serviceId is required');
    }
    return this.payments.inquiry({
      serviceId: body.serviceId,
      customerInputs: body.customerInputs,
    });
  }

  @Post('payments')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async createPayment(
    @Body() body: CreatePaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() user: UserRecord,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!idempotencyKey?.trim()) {
      throw new BadRequestException('Idempotency-Key header is required');
    }
    const payment = parseCreatePaymentBody(body);

    if (payment.onBehalfOfUserId && user.role !== 'AGENT') {
      throw new ForbiddenException('Only agents may pay on behalf of a customer');
    }
    if (user.role !== 'CUSTOMER' && user.role !== 'AGENT') {
      throw new ForbiddenException('Only customers and agents may create payments');
    }
    const execution = await this.payments.payWithOutcome({
      userId: payment.onBehalfOfUserId ?? user.userId,
      serviceId: payment.serviceId,
      customerInputs: payment.customerInputs,
      billAmount: payment.billAmount,
      channel: payment.onBehalfOfUserId ? 'AGENT_TERMINAL' : 'APP',
      ...(payment.onBehalfOfUserId ? { agentUserId: user.userId } : {}),
      idempotencyKey: idempotencyKey.trim(),
    });
    response.status(
      execution.created ? HttpStatus.CREATED : HttpStatus.OK,
    );
    return execution.result;
  }

  @Get('payments/:reference')
  async getPayment(
    @Param('reference') reference: string,
    @CurrentUser() user: UserRecord,
  ) {
    const payment = await this.payments.getPayment(reference);
    if (
      user.role !== 'SUPPORT' &&
      user.role !== 'ADMIN' &&
      payment.userId !== user.userId
    ) {
      throw new ForbiddenError('Only the payment owner may view this payment');
    }
    return this.payments.getByReference(reference);
  }

  @Get('support/payments/:reference')
  @Roles('SUPPORT', 'ADMIN')
  async getSupportPayment(@Param('reference') reference: string) {
    return this.payments.getSupportDetails(reference);
  }

  @Post('payments/:reference/refund-requests')
  @Roles('CUSTOMER')
  async requestRefund(
    @Param('reference') reference: string,
    @Body() body: RefundRequestDto,
    @CurrentUser() user: UserRecord,
  ) {
    if (typeof body?.reason !== 'string') {
      throw new BadRequestException('reason is required');
    }
    return this.payments.requestRefund(reference, user.userId, body.reason);
  }

  @Post('support/payments/:reference/refund-approval')
  @Roles('SUPPORT', 'ADMIN')
  async approveRefund(
    @Param('reference') reference: string,
    @CurrentUser() user: UserRecord,
  ) {
    return this.payments.approveRefund(reference, user.userId);
  }
}

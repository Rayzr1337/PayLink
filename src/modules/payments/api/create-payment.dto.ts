export class CreatePaymentDto {
  serviceId!: string;
  customerInputs!: Record<string, string>;
  billAmount!: string;
  onBehalfOfUserId?: string;
}


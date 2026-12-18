import type { PaymentResultPort } from '../../../shared/ports';

export type ApplyBillerResultInput = Parameters<
  PaymentResultPort['applyBillerResult']
>[0];

export class InMemoryPaymentResult implements PaymentResultPort {
  readonly calls: ApplyBillerResultInput[] = [];

  async applyBillerResult(
    input: ApplyBillerResultInput,
  ): Promise<'APPLIED' | 'IGNORED_DUPLICATE'> {
    this.calls.push({ ...input });
    return 'APPLIED';
  }
}

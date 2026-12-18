import type { CommissionPort } from '../ports';

export type CommissionCredit = Parameters<CommissionPort['credit']>[0];

export class FakeCommission implements CommissionPort {
  private readonly creditLog: CommissionCredit[] = [];

  async credit(input: CommissionCredit): Promise<void> {
    this.creditLog.push({ ...input });
  }

  get credits(): CommissionCredit[] {
    return this.creditLog.map((credit) => ({ ...credit }));
  }
}

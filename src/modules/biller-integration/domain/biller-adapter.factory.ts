import { NotFoundError } from '../../../shared';
import type { BillerAdapter } from './biller-adapter.interface';

export class BillerAdapterFactory {
  private readonly adapters = new Map<string, BillerAdapter>();

  constructor(adapters: Iterable<BillerAdapter> = []) {
    for (const adapter of adapters) {
      this.register(adapter);
    }
  }

  register(adapter: BillerAdapter): void {
    const key = BillerAdapterFactory.normalizeCode(adapter.billerCode);
    this.adapters.set(key, adapter);
  }

  getAdapter(billerCode: string): BillerAdapter {
    const key = BillerAdapterFactory.normalizeCode(billerCode);
    const adapter = this.adapters.get(key);
    if (!adapter) {
      throw new NotFoundError(`Unknown biller: ${billerCode}`);
    }
    return adapter;
  }

  hasAdapter(billerCode: string): boolean {
    return this.adapters.has(BillerAdapterFactory.normalizeCode(billerCode));
  }

  listSupportedBillers(): string[] {
    return [...this.adapters.keys()];
  }

  private static normalizeCode(billerCode: string): string {
    return billerCode.trim().toUpperCase();
  }
}

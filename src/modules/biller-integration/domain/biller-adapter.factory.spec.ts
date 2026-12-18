import { Money, NotFoundError } from '../../../shared';
import { BillerAdapterFactory } from './biller-adapter.factory';
import {
  HttpTimeoutError,
  type BillerAdapter,
  type BillerPayResult,
  type BillerStatusQueryResult,
} from './biller-adapter.interface';

class DummyNewBillerAdapter implements BillerAdapter {
  readonly billerCode = 'DUMMY_BILLER';

  async inquiry(): Promise<{ amountDue: Money }> {
    return { amountDue: Money.of('42.00') };
  }

  async pay(): Promise<BillerPayResult> {
    return { outcome: 'CONFIRMED', billerReference: 'DUMMY-1' };
  }

  async queryStatus(): Promise<BillerStatusQueryResult> {
    return { outcome: 'CONFIRMED' };
  }
}

describe('BillerAdapterFactory', () => {
  it('resolves adapters case-insensitively and lists registered biller codes', () => {
    const dummy = new DummyNewBillerAdapter();
    const factory = new BillerAdapterFactory([dummy]);

    expect(factory.hasAdapter('dummy_biller')).toBe(true);
    expect(factory.getAdapter('  Dummy_Biller  ')).toBe(dummy);
    expect(factory.listSupportedBillers()).toEqual(['DUMMY_BILLER']);
  });

  it('Hard case #8: supports registering a new biller adapter without changing existing adapters', async () => {
    const existing: BillerAdapter = {
      billerCode: 'EXISTING',
      inquiry: async () => ({ amountDue: Money.of('10.00') }),
      pay: async () => ({ outcome: 'CONFIRMED' }),
      queryStatus: async () => ({ outcome: 'CONFIRMED' }),
    };

    const factory = new BillerAdapterFactory([existing]);
    expect(factory.hasAdapter('DUMMY_BILLER')).toBe(false);

    factory.register(new DummyNewBillerAdapter());

    expect(factory.listSupportedBillers()).toEqual(['EXISTING', 'DUMMY_BILLER']);
    const result = await factory.getAdapter('DUMMY_BILLER').pay({
      reference: 'PL-20261218-00000099',
      fields: {},
      amount: Money.of('42.00'),
    });
    expect(result).toEqual({
      outcome: 'CONFIRMED',
      billerReference: 'DUMMY-1',
    });
  });

  it('throws NotFoundError when biller code is not registered', () => {
    const factory = new BillerAdapterFactory();

    expect(() => factory.getAdapter('MISSING')).toThrow(NotFoundError);
  });

  it('exposes HttpTimeoutError with url and timeout metadata', () => {
    const err = new HttpTimeoutError('http://mock/pay', 10000);

    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('HttpTimeoutError');
    expect(err.url).toBe('http://mock/pay');
    expect(err.timeoutMs).toBe(10000);
    expect(err.message).toContain('10000ms');
  });
});

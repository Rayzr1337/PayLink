import { billerCodeFromName } from './biller-code';

describe('billerCodeFromName', () => {
  it('derives the biller code from the trimmed, uppercase biller name', () => {
    expect(billerCodeFromName('  ElectroCo  ')).toBe('ELECTROCO');
    expect(billerCodeFromName('TopUpNet')).toBe('TOPUPNET');
  });
});

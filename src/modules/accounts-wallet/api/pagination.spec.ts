import { parsePagination } from './pagination';

describe('parsePagination', () => {
  it('uses defaults when query values are absent', () => {
    expect(parsePagination({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('parses page and pageSize and accepts limit as an alias', () => {
    expect(parsePagination({ page: '2', pageSize: '10' })).toEqual({
      page: 2,
      pageSize: 10,
    });
    expect(parsePagination({ limit: '5' })).toEqual({ page: 1, pageSize: 5 });
  });

  it('caps pageSize at 100', () => {
    expect(parsePagination({ pageSize: '500' })).toEqual({
      page: 1,
      pageSize: 100,
    });
  });

  it.each([
    [{ page: '0' }],
    [{ page: '-1' }],
    [{ page: 'abc' }],
    [{ pageSize: '0' }],
    [{ limit: 'x' }],
    [{ page: '1.5' }],
  ])('rejects invalid pagination %#', (query) => {
    let error: unknown;
    try {
      parsePagination(query);
    } catch (caught: unknown) {
      error = caught;
    }
    expect(error).toMatchObject({ code: 'INVALID_INPUT' });
  });
});

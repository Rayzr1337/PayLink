import { InvalidInputError } from '../domain/errors/invalid-input.error';

export interface Pagination {
  page: number;
  pageSize: number;
}

const MAX_PAGE_SIZE = 100;

export function parsePagination(
  query: Record<string, unknown>,
): Pagination {
  const page = parsePositiveInt(query.page, 'page') ?? 1;

  let pageSize = parsePositiveInt(query.pageSize, 'pageSize');
  if (pageSize === undefined) {
    pageSize = parsePositiveInt(query.limit, 'limit');
  }
  if (pageSize === undefined) {
    pageSize = 20;
  }
  if (pageSize > MAX_PAGE_SIZE) {
    pageSize = MAX_PAGE_SIZE;
  }

  return { page, pageSize };
}

function parsePositiveInt(value: unknown, field: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new InvalidInputError(`${field} must be a positive integer`);
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new InvalidInputError(`${field} must be a positive integer`);
  }
  return parsed;
}

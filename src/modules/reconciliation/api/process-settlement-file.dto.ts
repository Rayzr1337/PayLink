import { BadRequestException } from '@nestjs/common';

export interface ProcessSettlementFileDto {
  readonly billerCode: string;
  readonly date: string;
  readonly csv: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function validateProcessSettlementFileBody(
  body: unknown,
): ProcessSettlementFileDto {
  if (typeof body !== 'object' || body === null) {
    throw new BadRequestException('Request body must be an object');
  }

  const candidate = body as Record<string, unknown>;
  const billerCode = candidate.billerCode;
  const date = candidate.date;
  const csv = candidate.csv;

  if (typeof billerCode !== 'string' || billerCode.trim().length === 0) {
    throw new BadRequestException('billerCode must be a non-empty string');
  }
  if (
    typeof date !== 'string' ||
    !DATE_PATTERN.test(date) ||
    Number.isNaN(new Date(date).getTime())
  ) {
    throw new BadRequestException('date must be a YYYY-MM-DD string');
  }
  if (typeof csv !== 'string' || csv.trim().length === 0) {
    throw new BadRequestException('csv must be a non-empty string');
  }

  return { billerCode: billerCode.trim(), date, csv };
}

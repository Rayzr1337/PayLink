import { InvalidInputError } from '../errors/invalid-input.error';

const PHONE_PATTERN = /^\+?\d{7,15}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface NormalizedCustomerRegistration {
  fullName: string;
  phone: string;
  email: string | null;
}

export function normalizeCustomerRegistration(input: {
  fullName?: unknown;
  phone?: unknown;
  email?: unknown;
}): NormalizedCustomerRegistration {
  const fullName = requireText(input.fullName, 'fullName');
  const phone = requireText(input.phone, 'phone');
  if (!PHONE_PATTERN.test(phone)) {
    throw new InvalidInputError('Phone number format is invalid');
  }

  let email: string | null = null;
  if (input.email !== undefined && input.email !== null && input.email !== '') {
    if (typeof input.email !== 'string') {
      throw new InvalidInputError('Email must be a string');
    }
    email = input.email.trim();
    if (!EMAIL_PATTERN.test(email)) {
      throw new InvalidInputError('Email format is invalid');
    }
  }

  return { fullName, phone, email };
}

export function normalizeVerificationReason(reasonInput?: unknown): string {
  if (reasonInput === undefined || reasonInput === null) {
    return 'Customer verified by admin';
  }
  if (typeof reasonInput !== 'string') {
    throw new InvalidInputError('Reason must be a string');
  }
  const trimmed = reasonInput.trim();
  return trimmed.length > 0 ? trimmed : 'Customer verified by admin';
}

export function assertValidUserId(userId: string): void {
  if (!UUID_PATTERN.test(userId)) {
    throw new InvalidInputError('User id must be a valid UUID');
  }
}

function requireText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new InvalidInputError(`${field} is required`);
  }
  return value.trim();
}

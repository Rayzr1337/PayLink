export type UserRole = 'CUSTOMER' | 'AGENT' | 'SUPPORT' | 'ADMIN';
export type VerificationLevel = 'BASIC' | 'VERIFIED';

export interface UserRecord {
  userId: string;
  name: string;
  phone: string;
  email: string | null;
  role: UserRole;
  verificationLevel: VerificationLevel;
}

export interface UserRepository {
  findById(userId: string): Promise<UserRecord | null>;
  findByPhone(phone: string): Promise<UserRecord | null>;
  findSystemUser(): Promise<UserRecord | null>;
  createCustomer(input: {
    fullName: string;
    phone: string;
    email?: string | null;
  }): Promise<{ user: UserRecord; walletId: string }>;
  updateVerificationLevel(
    userId: string,
    level: VerificationLevel,
  ): Promise<UserRecord>;
}

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

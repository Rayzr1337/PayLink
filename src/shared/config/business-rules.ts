export interface BusinessRules {
  dailyLimit: {
    BASIC: string;
    VERIFIED: string;
  };
  minSingle: string;
  maxSingle: string;
  fixedFee: string;
  mobilePercentage: number;
  mobileMinimumFee: string;
  internetTiers: Array<{
    upToAmount: string | null;
    fee: string;
  }>;
  commissionPercentage: number;
  velocityMaxAttempts: number;
  velocityWindowSeconds: number;
  velocityBlockMinutes: number;
  billerTimeoutMs: number;
  unknownRetryDelaysMinutes: number[];
  notificationMaxAttempts: number;
}

export const BUSINESS_RULES = Symbol('BUSINESS_RULES');

export const DEFAULT_BUSINESS_RULES: BusinessRules = {
  dailyLimit: {
    BASIC: '5000.00',
    VERIFIED: '30000.00',
  },
  minSingle: '5.00',
  maxSingle: '10000.00',
  fixedFee: '2.50',
  mobilePercentage: 1.5,
  mobileMinimumFee: '1.00',
  internetTiers: [
    { upToAmount: '200.00', fee: '2.00' },
    { upToAmount: null, fee: '4.00' },
  ],
  commissionPercentage: 40,
  velocityMaxAttempts: 5,
  velocityWindowSeconds: 60,
  velocityBlockMinutes: 10,
  billerTimeoutMs: 10000,
  unknownRetryDelaysMinutes: [1, 5, 15],
  notificationMaxAttempts: 3,
};

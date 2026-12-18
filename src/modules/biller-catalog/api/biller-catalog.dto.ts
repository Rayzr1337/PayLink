export interface BillerResponseDto {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly active: boolean;
}

export interface BillerServiceResponseDto {
  readonly id: string;
  readonly name: string;
  readonly requiredFields: readonly string[];
  readonly minAmount: string;
  readonly maxAmount: string;
  readonly active: boolean;
}

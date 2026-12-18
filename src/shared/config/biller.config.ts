import { DEFAULT_BUSINESS_RULES } from './business-rules';

export type ElectroCoApiVersion = 'v1' | 'v2';

export interface BillerConfig {
  baseUrl: string;
  callbackBaseUrl: string;
  timeoutMs: number;
  electroCoApiVersion: ElectroCoApiVersion;
  electroCoV2Secret: string;
}

export const BILLER_CONFIG = Symbol('BILLER_CONFIG');

export function loadBillerConfig(
  env: NodeJS.ProcessEnv = process.env,
): BillerConfig {
  const rawTimeout = Number(env.BILLER_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout > 0
      ? rawTimeout
      : DEFAULT_BUSINESS_RULES.billerTimeoutMs;

  const rawVersion = (env.ELECTROCO_API_VERSION ?? 'v1').trim().toLowerCase();
  const electroCoApiVersion: ElectroCoApiVersion =
    rawVersion === 'v2' ? 'v2' : 'v1';

  return {
    baseUrl: (env.MOCK_BILLERS_URL ?? 'http://localhost:4000').replace(
      /\/+$/,
      '',
    ),
    callbackBaseUrl: (
      env.PUBLIC_CALLBACK_BASE_URL ?? 'http://localhost:3000'
    ).replace(/\/+$/, ''),
    timeoutMs,
    electroCoApiVersion,
    electroCoV2Secret: env.ELECTROCO_V2_SECRET ?? 'dev-electroco-v2-secret',
  };
}

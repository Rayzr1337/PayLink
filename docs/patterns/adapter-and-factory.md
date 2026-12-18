# Pattern: Adapter and Factory (owner: David)

## Problem it solves

PayLink calls three billers with incompatible protocols: ElectroCo is synchronous REST/JSON, AquaCo is SOAP-style XML over HTTP, and TopUpNet is asynchronous REST/JSON with a callback. Without adapters, `BillerGatewayService` had to know every URL, field name, XML tag, and error code, and adding a biller meant editing the payment-facing gateway and retesting every branch. That violates NFR-4 (adding a biller changes only the integration module/configuration) and makes NFR-3 (one slow/down biller must not affect the others) fragile.

The **Adapter** pattern puts each biller's protocol and result mapping behind one `BillerAdapter` interface (`inquiry`, `pay`, `queryStatus`). The **Factory** (`BillerAdapterFactory`) maps a normalized biller code to the registered adapter, so `BillerGatewayService` depends only on the interface and the rest of PayLink never imports a concrete adapter. Adding a new biller is a new adapter folder plus registration/configuration; Hard case #8 is covered by registering `DummyNewBillerAdapter` in `biller-adapter.factory.spec.ts`.

## Code before (paste the plain version, committed on its own commit)

Plain green implementation from commit `0cfeca7` (`src/modules/biller-integration/application/biller-gateway.service.ts`), before the refactor commit `5fa336f`:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  Money,
  NotFoundError,
  type BillerGatewayPort,
  type BillerOutcome,
  type StatusQueryOutcome,
} from '../../../shared';
import {
  BILLER_CONFIG,
  loadBillerConfig,
  type BillerConfig,
} from '../../../shared/config/biller.config';

const AQUACO_ERROR_REASONS: Record<string, string> = {
  E101: 'E101: Payment amount exceeds bill amount',
  E500: 'E500: Internal error at AquaCo',
};

function extractXmlTag(xml: string, tagName: string): string | null {
  const regex = new RegExp(
    `<(?:[\\w-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${tagName}>`,
    'i',
  );
  const match = regex.exec(xml);
  return match ? match[1].trim() : null;
}

@Injectable()
export class BillerGatewayService implements BillerGatewayPort {
  private readonly config: BillerConfig;

  constructor(
    @Optional() @Inject(BILLER_CONFIG) config?: BillerConfig,
  ) {
    this.config = config ?? loadBillerConfig();
  }

  static fromConfig(config: BillerConfig): BillerGatewayService {
    return new BillerGatewayService(config);
  }

  private async postWithTimeout(
    url: string,
    headers: Record<string, string>,
    body: string,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      return await fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async getWithTimeout(url: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      return await fetch(url, {
        method: 'GET',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private isAbortError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name?: unknown }).name === 'AbortError'
    );
  }

  async inquiry(input: {
    billerCode: string;
    fields: Record<string, string>;
  }): Promise<{ amountDue: Money }> {
    const code = input.billerCode.trim().toUpperCase();

    if (code === 'ELECTROCO') {
      const res = await this.postWithTimeout(
        `${this.config.baseUrl}/electroco/v1/inquiry`,
        { 'Content-Type': 'application/json' },
        JSON.stringify({ meterNumber: input.fields.meterNumber ?? '' }),
      );
      if (!res.ok) {
        throw new Error(`ElectroCo inquiry failed with status ${res.status}`);
      }
      const data = (await res.json()) as { amountDue: string };
      return { amountDue: Money.of(data.amountDue) };
    }

    if (code === 'AQUACO') {
      const accountNo = input.fields.AccountNo ?? input.fields.accountNo ?? '';
      const res = await this.postWithTimeout(
        `${this.config.baseUrl}/aquaco/soap`,
        { 'Content-Type': 'application/xml' },
        `<InquiryRequest><AccountNo>${accountNo}</AccountNo></InquiryRequest>`,
      );
      if (!res.ok) {
        throw new Error(`AquaCo inquiry failed with status ${res.status}`);
      }
      const xml = await res.text();
      const amountDue = extractXmlTag(xml, 'AmountDue');
      if (!amountDue) {
        throw new Error('AquaCo inquiry response missing AmountDue');
      }
      return { amountDue: Money.of(amountDue) };
    }

    if (code === 'TOPUPNET') {
      return { amountDue: Money.of('0.00') };
    }

    throw new NotFoundError(`Unknown biller: ${input.billerCode}`);
  }

  async pay(input: {
    billerCode: string;
    reference: string;
    fields: Record<string, string>;
    amount: Money;
  }): Promise<{
    outcome: BillerOutcome;
    billerReference?: string;
    reason?: string;
  }> {
    const code = input.billerCode.trim().toUpperCase();

    try {
      if (code === 'ELECTROCO') {
        const res = await this.postWithTimeout(
          `${this.config.baseUrl}/electroco/v1/pay`,
          { 'Content-Type': 'application/json' },
          JSON.stringify({
            reference: input.reference,
            meterNumber: input.fields.meterNumber ?? '',
            amount: input.amount.toString(),
          }),
        );
        if (!res.ok) {
          return {
            outcome: 'REFUSED',
            reason: `ElectroCo HTTP ${res.status}`,
          };
        }
        const data = (await res.json()) as {
          status: 'PAID' | 'REFUSED';
          receiptId?: string;
          reason?: string;
        };
        if (data.status === 'PAID') {
          return { outcome: 'CONFIRMED', billerReference: data.receiptId };
        }
        return {
          outcome: 'REFUSED',
          reason: data.reason ?? 'ElectroCo refused payment',
        };
      }

      if (code === 'AQUACO') {
        const accountNo =
          input.fields.AccountNo ?? input.fields.accountNo ?? '';
        const res = await this.postWithTimeout(
          `${this.config.baseUrl}/aquaco/soap`,
          { 'Content-Type': 'application/xml' },
          `<PayRequest><Ref>${input.reference}</Ref><AccountNo>${accountNo}</AccountNo><Amount>${input.amount.toString()}</Amount></PayRequest>`,
        );
        if (!res.ok) {
          return {
            outcome: 'REFUSED',
            reason: `AquaCo HTTP ${res.status}`,
          };
        }
        const xml = await res.text();
        const responseCode = extractXmlTag(xml, 'Code') ?? 'E500';
        if (responseCode === '00') {
          const receiptId = extractXmlTag(xml, 'ReceiptId') ?? undefined;
          return { outcome: 'CONFIRMED', billerReference: receiptId };
        }
        const message = extractXmlTag(xml, 'Message');
        const mapped =
          AQUACO_ERROR_REASONS[responseCode] ??
          `AquaCo error ${responseCode}`;
        return {
          outcome: 'REFUSED',
          reason: message ? `${responseCode}: ${message}` : mapped,
        };
      }

      if (code === 'TOPUPNET') {
        const res = await this.postWithTimeout(
          `${this.config.baseUrl}/topupnet/topup`,
          { 'Content-Type': 'application/json' },
          JSON.stringify({
            reference: input.reference,
            phoneNumber: input.fields.phoneNumber ?? '',
            amount: input.amount.toString(),
            callbackUrl: `${this.config.callbackBaseUrl}/callbacks/topupnet`,
          }),
        );
        if (res.status === 202 || res.ok) {
          return { outcome: 'ACCEPTED_ASYNC' };
        }
        return {
          outcome: 'REFUSED',
          reason: `TopUpNet HTTP ${res.status}`,
        };
      }
    } catch (error) {
      if (this.isAbortError(error)) {
        return {
          outcome: 'TIMEOUT',
          reason: `Biller ${input.billerCode} timed out after ${this.config.timeoutMs}ms`,
        };
      }
      throw error;
    }

    throw new NotFoundError(`Unknown biller: ${input.billerCode}`);
  }

  async queryStatus(input: {
    billerCode: string;
    reference: string;
  }): Promise<{ outcome: StatusQueryOutcome }> {
    const code = input.billerCode.trim().toUpperCase();

    if (code === 'ELECTROCO') {
      const res = await this.getWithTimeout(
        `${this.config.baseUrl}/electroco/v1/payments/${encodeURIComponent(input.reference)}`,
      );
      if (!res.ok) {
        return { outcome: 'PENDING' };
      }
      const data = (await res.json()) as {
        status: 'PAID' | 'REFUSED' | 'NOT_FOUND';
      };
      if (data.status === 'PAID') return { outcome: 'CONFIRMED' };
      if (data.status === 'REFUSED') return { outcome: 'REFUSED' };
      return { outcome: 'NOT_FOUND' };
    }

    if (code === 'AQUACO') {
      const res = await this.postWithTimeout(
        `${this.config.baseUrl}/aquaco/soap`,
        { 'Content-Type': 'application/xml' },
        `<StatusRequest><Ref>${input.reference}</Ref></StatusRequest>`,
      );
      if (!res.ok) {
        return { outcome: 'PENDING' };
      }
      const xml = await res.text();
      const status = extractXmlTag(xml, 'Status');
      if (status === 'PAID') return { outcome: 'CONFIRMED' };
      if (status === 'REFUSED') return { outcome: 'REFUSED' };
      return { outcome: 'NOT_FOUND' };
    }

    if (code === 'TOPUPNET') {
      const res = await this.getWithTimeout(
        `${this.config.baseUrl}/topupnet/payments/${encodeURIComponent(input.reference)}`,
      );
      if (!res.ok) {
        return { outcome: 'PENDING' };
      }
      const data = (await res.json()) as {
        status: 'PAID' | 'REFUSED' | 'PENDING' | 'NOT_FOUND';
      };
      if (data.status === 'PAID') return { outcome: 'CONFIRMED' };
      if (data.status === 'REFUSED') return { outcome: 'REFUSED' };
      if (data.status === 'PENDING') return { outcome: 'PENDING' };
      return { outcome: 'NOT_FOUND' };
    }

    throw new NotFoundError(`Unknown biller: ${input.billerCode}`);
  }
}
```

## AI refactoring prompt (paste exactly)

```text
Role: Senior Node.js engineer writing biller integrations and CI/CD for PayLink.

Context: Parts A and B of docs/phase-2-plan.md (biller contracts in A7, ports in B4). The current green commit 0cfeca7 has one large BillerGatewayService with inline if/else dispatch, duplicated AbortController timeout code, and protocol parsing for ElectroCo, AquaCo, and TopUpNet.

Task: Refactor BillerGatewayService using Adapter and Factory. Extract a BillerAdapter interface (inquiry, pay, queryStatus), ElectroCoAdapter, AquaCoAdapter (XML building/parsing and error-code mapping), TopUpNetAdapter, a shared FetchBillerHttpClient with a 10-second AbortController timeout, and a BillerAdapterFactory that resolves adapters by biller code. Keep BillerGatewayService implementing BillerGatewayPort and return TIMEOUT when a pay call times out.

Constraints: adapters and their HTTP clients must be isolated so one slow/down biller never slows or fails another (NFR-3); implement BillerAdapter and register in the factory only; no other module is modified; use the Money type for amounts; tests first; keep existing behavior green.

Output: test changes, refactored code, and a list of biller behaviours you assumed.
```

## AI answer (summary or paste)

The refactor created `BillerAdapter`/result types in `domain/biller-adapter.interface.ts`, `BillerAdapterFactory` in `domain/biller-adapter.factory.ts`, per-biller adapters under `infrastructure/{electroco,aquaco,topupnet}/`, and `FetchBillerHttpClient` in `infrastructure/fetch-biller-http-client.ts`. `BillerGatewayService` shrank to port delegation plus timeout mapping. `createDefaultAdapterFactory` builds one HTTP client per adapter. Tests were added for factory resolution/registration (Hard case #8), timeout isolation, and the live mock-billers integration suite (Hard cases #2, #3, #6).

## Critique: what was wrong, unnecessary, or risky

- **Callback URL capture was too early.** The first refactor passed `config.callbackBaseUrl` as a string into `TopUpNetAdapter`, but the integration test discovers the Nest app's port only after `app.listen(0)`. The fix (commit `fc01996`) passes a lazy provider `() => config.callbackBaseUrl`, so each TopUpNet pay call reads the current callback base URL. This also keeps tests from needing a fixed port.
- **One shared HTTP client would be risky.** A single client instance shared across adapters concentrates connection state; the final design injects a separate `FetchBillerHttpClient` per adapter and the integration test runs a 12-second ElectroCo delay in parallel with a healthy AquaCo payment, verifying ElectroCo returns `TIMEOUT` while AquaCo returns `CONFIRMED` (Hard case #2, NFR-3).
- **Transport errors outside `pay` are not all mapped to outcomes.** `BillerGatewayService.pay` maps `HttpTimeoutError` to `{ outcome: 'TIMEOUT' }`, and `queryStatus` now maps it to `{ outcome: 'PENDING' }`; inquiry failures still throw so the caller can report a clear error and create no payment. This is deliberate but must stay documented for callers.
- **XML parsing is intentionally small.** `AquaCoAdapter` uses regex tag extraction and escapes input values manually; it handles the mock contract's simple messages but is not a full XML parser. If AquaCo starts sending attributes, namespaces, or nested amounts, this adapter needs a real XML parser and round-trip tests.
- **Config coupling was fixed for injected configs.** When v2 was first added, `ElectroCoAdapter` read `ELECTROCO_API_VERSION`/`ELECTROCO_V2_SECRET` directly from `loadBillerConfig()`, so `BillerGatewayService.fromConfig()` ignored a custom `BillerConfig` and tests only passed when env happened to match. `createDefaultAdapterFactory` now passes the resolved version and secret into `ElectroCoAdapter` (and the adapter only loads the environment when an option is omitted); the gateway test covers a v2 config while `ELECTROCO_API_VERSION` is set to `v1` in the environment.

## Final code (link to the files)

- `src/modules/biller-integration/domain/biller-adapter.interface.ts`
- `src/modules/biller-integration/domain/biller-adapter.factory.ts`
- `src/modules/biller-integration/application/biller-gateway.service.ts`
- `src/modules/biller-integration/infrastructure/fetch-biller-http-client.ts`
- `src/modules/biller-integration/infrastructure/electroco/electroco.adapter.ts`
- `src/modules/biller-integration/infrastructure/electroco/electroco-v2.adapter.ts` (change request, separate PR)
- `src/modules/biller-integration/infrastructure/aquaco/aquaco.adapter.ts`
- `src/modules/biller-integration/infrastructure/topupnet/topupnet.adapter.ts`
- `src/modules/biller-integration/domain/biller-adapter.factory.spec.ts`
- `src/modules/biller-integration/application/biller-gateway.service.spec.ts`
- `src/modules/biller-integration/biller-integration.integration.spec.ts`

## Folders

| Pattern | Folders |
| :--- | :--- |
| Adapter | `src/modules/biller-integration/infrastructure/electroco`, `src/modules/biller-integration/infrastructure/aquaco`, `src/modules/biller-integration/infrastructure/topupnet`, `src/modules/biller-integration/domain/biller-adapter.interface.ts`, `src/modules/biller-integration/infrastructure/fetch-biller-http-client.ts` |
| Factory | `src/modules/biller-integration/domain/biller-adapter.factory.ts`, registration in `src/modules/biller-integration/application/biller-gateway.service.ts` |
| Mock billers | `mock-billers/src/routes/electroco.ts`, `mock-billers/src/routes/aquaco.ts`, `mock-billers/src/routes/topupnet.ts` |

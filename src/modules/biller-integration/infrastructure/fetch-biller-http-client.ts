import {
  HttpTimeoutError,
  type BillerHttpClient,
  type HttpRequest,
  type HttpResponse,
} from '../domain/biller-adapter.interface';

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

export class FetchBillerHttpClient implements BillerHttpClient {
  constructor(private readonly timeoutMs: number) {}

  async request(req: HttpRequest): Promise<HttpResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        signal: controller.signal,
      });
      const bodyText = await response.text();
      return {
        status: response.status,
        ok: response.ok,
        bodyText,
      };
    } catch (error) {
      if (isAbortError(error)) {
        throw new HttpTimeoutError(req.url, this.timeoutMs);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

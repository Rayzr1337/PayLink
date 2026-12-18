export class NotificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotificationError';
  }
}

export class ProviderError extends Error {
  constructor(readonly provider: string, readonly reason: string) {
    super(`${provider} provider failed: ${reason}`);
    this.name = 'ProviderError';
  }
}

export interface SmsProviderPort {
  send(input: {
    to: string;
    message: string;
  }): Promise<void>;
}

export const SMS_PROVIDER_PORT = Symbol('SMS_PROVIDER_PORT');

export interface PushProviderPort {
  send(input: {
    userId: string;
    title: string;
    body: string;
  }): Promise<void>;
}

export const PUSH_PROVIDER_PORT = Symbol('PUSH_PROVIDER_PORT');

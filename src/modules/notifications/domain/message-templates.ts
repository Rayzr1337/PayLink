export interface NotificationTemplateContext {
  readonly reference: string;
  readonly reason?: string;
  readonly amount?: string;
}

export function paymentCompletedMessage(context: NotificationTemplateContext): string {
  return `Your payment ${context.reference} has been completed successfully.`;
}

export function paymentFailedMessage(context: NotificationTemplateContext): string {
  const reason = context.reason ? ` (${context.reason})` : '';
  return `Your payment ${context.reference} failed${reason}.`;
}

export function paymentRefundedMessage(context: NotificationTemplateContext): string {
  return `Your payment ${context.reference} has been refunded.`;
}

export const NOTIFICATION_TITLE = 'PayLink';

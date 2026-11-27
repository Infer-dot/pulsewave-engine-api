import { AlertPayload } from '../incident.service.js';

export const CHECK_QUEUE = 'check-queue';
export const CHECK_JOB = 'execute-check';

export const NOTIFICATION_QUEUE = 'notification-queue';
export const NOTIFICATION_JOB = 'send-alert';

/**
 * Data payload passed to BullMQ for recurring check execution.
 */
export interface CheckJobData {
  monitorId: string;
}

/**
 * Data payload passed to BullMQ for decoupled incident notification dispatch.
 */
export interface NotificationJobData {
  monitorId: string;
  alert: AlertPayload;
}

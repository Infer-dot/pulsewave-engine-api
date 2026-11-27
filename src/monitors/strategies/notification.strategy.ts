import { NotificationType } from '../entities/notification-channel.entity.js';
import { AlertPayload } from '../incident.service.js';
import { NotificationChannel } from '../entities/notification-channel.entity.js';

export interface NotificationStrategy {
  readonly type: NotificationType;
  send(alert: AlertPayload, channel: NotificationChannel): Promise<void>;
}

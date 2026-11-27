import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType } from '../entities/notification-channel.entity.js';
import { NotificationStrategy } from './notification.strategy.js';
import { WebhookNotificationStrategy } from './webhook-notification.strategy.js';
import { EmailNotificationStrategy } from './email-notification.strategy.js';

@Injectable()
export class NotificationStrategyResolver {
  private readonly strategies = new Map<NotificationType, NotificationStrategy>();

  constructor(
    webhookStrategy: WebhookNotificationStrategy,
    emailStrategy: EmailNotificationStrategy,
  ) {
    this.strategies.set(webhookStrategy.type, webhookStrategy);
    this.strategies.set(emailStrategy.type, emailStrategy);
  }

  resolve(type: NotificationType): NotificationStrategy {
    const strategy = this.strategies.get(type);
    if (!strategy) {
      throw new NotFoundException(
        `No notification strategy registered for channel type: ${type}`,
      );
    }
    return strategy;
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { NotificationStrategy } from './notification.strategy.js';
import {
  NotificationType,
  NotificationChannel,
} from '../entities/notification-channel.entity.js';
import { AlertPayload } from '../incident.service.js';
import { assertSafeUrl } from '../utils/ssrf-guard.js';
import { formatFetchError } from '../utils/fetch-error.js';

@Injectable()
export class WebhookNotificationStrategy implements NotificationStrategy {
  private readonly logger = new Logger(WebhookNotificationStrategy.name);
  readonly type = NotificationType.WEBHOOK;

  async send(alert: AlertPayload, channel: NotificationChannel): Promise<void> {
    // 🛡️ SSRF Guard: Validate destination before any outbound connection
    await assertSafeUrl(channel.destination);

    const isOutage = alert.type === 'OUTAGE';
    const durationStr =
      alert.durationMs !== null && alert.durationMs !== undefined
        ? `${Math.round(alert.durationMs / 1000)}s`
        : 'N/A';

    const formattedMessage = isOutage
      ? `🔴 OUTAGE: ${alert.monitorName} is DOWN (Status: ${alert.statusCode ?? 'N/A'}). Error: ${alert.errorMessage ?? 'Target unreachable'}`
      : `🟢 RECOVERY: ${alert.monitorName} is back UP (Downtime: ${durationStr}).`;

    const payload = {
      content: formattedMessage,
      text: formattedMessage,
      event: alert.type,
      monitor: {
        id: alert.monitorId,
        name: alert.monitorName,
        url: alert.url,
      },
      incident: {
        status: alert.status,
        statusCode: alert.statusCode,
        responseTimeMs: alert.responseTimeMs,
        errorMessage: alert.errorMessage,
        startedAt: alert.startedAt,
        resolvedAt: alert.resolvedAt,
        durationMs: alert.durationMs,
        failureCount: alert.failureCount,
      },
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(channel.destination, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'UptimeMonitor-Webhook/1.0',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      await response.body?.cancel();

      if (!response.ok) {
        throw new Error(
          `Webhook delivery failed with HTTP status ${response.status} (${response.statusText})`,
        );
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error(
          `Webhook request timed out after 5000ms: ${channel.destination}`,
        );
      }
      throw new Error(formatFetchError(err, 'Webhook delivery failed'), {
        cause: err,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

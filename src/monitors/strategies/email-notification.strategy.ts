import { Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { NotificationStrategy } from './notification.strategy.js';
import {
  NotificationType,
  NotificationChannel,
} from '../entities/notification-channel.entity.js';
import { AlertPayload } from '../incident.service.js';

@Injectable()
export class EmailNotificationStrategy implements NotificationStrategy {
  private readonly logger = new Logger(EmailNotificationStrategy.name);
  readonly type = NotificationType.EMAIL;

  async send(alert: AlertPayload, channel: NotificationChannel): Promise<void> {
    const isOutage = alert.type === 'OUTAGE';
    const durationStr =
      alert.durationMs !== null && alert.durationMs !== undefined
        ? `${Math.round(alert.durationMs / 1000)}s`
        : 'N/A';

    const subject = isOutage
      ? `🔴 [ALERT] Outage Detected: ${alert.monitorName}`
      : `🟢 [RESOLVED] Service Recovered: ${alert.monitorName}`;

    const body = isOutage
      ? `${alert.monitorName} is OUTAGE.\nURL: ${alert.url}\nStatus Code: ${alert.statusCode ?? 'N/A'}\nError: ${alert.errorMessage ?? 'Target unreachable'}\nStarted: ${alert.startedAt.toISOString()}`
      : `${alert.monitorName} is RECOVERY.\nURL: ${alert.url}\nDowntime Duration: ${durationStr}\nResolved: ${alert.resolvedAt ? alert.resolvedAt.toISOString() : 'Now'}`;

    if (!process.env.SMTP_HOST) {
      this.logger.log(
        `[MOCK EMAIL] To: ${channel.destination}, Subject: ${alert.type}, Body: ${alert.monitorName} is ${alert.type}`,
      );
      return;
    }

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          }
        : undefined,
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || 'alerts@uptimemonitor.local',
      to: channel.destination,
      subject,
      text: body,
    });
  }
}

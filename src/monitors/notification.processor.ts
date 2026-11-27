import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  NOTIFICATION_QUEUE,
  NotificationJobData,
} from './constants/queue.constants.js';
import { NotificationChannel } from './entities/notification-channel.entity.js';
import { NotificationStrategyResolver } from './strategies/notification-strategy.resolver.js';

@Processor(NOTIFICATION_QUEUE, { concurrency: 5 })
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    private readonly strategyResolver: NotificationStrategyResolver,
    @InjectRepository(NotificationChannel)
    private readonly channelRepository: Repository<NotificationChannel>,
  ) {
    super();
  }

  async process(job: Job<NotificationJobData>): Promise<void> {
    const { monitorId, alert } = job.data;

    // Fetch all active notification channels for this monitor
    const channels = await this.channelRepository.find({
      where: {
        monitor: { id: monitorId },
        isActive: true,
      },
    });

    if (channels.length === 0) {
      this.logger.debug(
        `[NOTIFICATION] No active notification channels configured for monitor "${monitorId}". Skipping.`,
      );
      return;
    }

    this.logger.log(
      `[NOTIFICATION] Dispatching ${alert.type} alert for "${alert.monitorName}" to ${channels.length} channel(s)...`,
    );

    // Constraint 3: Per-Channel Error Isolation: If one channel fails, log error and CONTINUE to the next channel
    for (const channel of channels) {
      try {
        const strategy = this.strategyResolver.resolve(channel.type);
        await strategy.send(alert, channel);
        this.logger.log(
          `[NOTIFICATION] Alert successfully delivered to ${channel.type} (${channel.destination})`,
        );
      } catch (err: any) {
        this.logger.error(
          `[NOTIFICATION] Delivery failed for ${channel.type} (${channel.destination}): ${err.message}`,
          err.stack,
        );
      }
    }
  }
}

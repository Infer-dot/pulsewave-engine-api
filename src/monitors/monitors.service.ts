import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { CreateMonitorDto } from './dto/create-monitor.dto.js';
import { UpdateMonitorDto } from './dto/update-monitor.dto.js';
import { CreateNotificationChannelDto } from './dto/create-notification-channel.dto.js';
import { InjectRepository } from '@nestjs/typeorm';
import { Monitor } from './entities/monitor.entity.js';
import { Check } from './entities/check.entity.js';
import {
  NotificationChannel,
  NotificationType,
} from './entities/notification-channel.entity.js';
import { QueryFailedError, Repository } from 'typeorm';
import { CheckStrategyResolver } from './strategies/check-strategy.resolver.js';
import { assertSafeUrl } from './utils/ssrf-guard.js';
import { CheckProducerService } from './check-producer.service.js';
import { IncidentService } from './incident.service.js';
import {
  NOTIFICATION_JOB,
  NOTIFICATION_QUEUE,
  NotificationJobData,
} from './constants/queue.constants.js';

@Injectable()
export class MonitorsService {
  private readonly logger = new Logger(MonitorsService.name);

  constructor(
    @InjectRepository(Monitor)
    private readonly monitorRepository: Repository<Monitor>,
    @InjectRepository(Check)
    private readonly checkRepository: Repository<Check>,
    @InjectRepository(NotificationChannel)
    private readonly notificationChannelRepository: Repository<NotificationChannel>,
    private readonly strategyResolver: CheckStrategyResolver,
    private readonly checkProducer: CheckProducerService,
    private readonly incidentService: IncidentService,
    @InjectQueue(NOTIFICATION_QUEUE)
    private readonly notificationQueue: Queue<NotificationJobData>,
  ) {}

  // 1. Create monitor scoped to authenticated user
  async create(
    userId: string,
    createMonitorDto: CreateMonitorDto,
  ): Promise<Monitor> {
    await assertSafeUrl(createMonitorDto.url);

    const monitor = this.monitorRepository.create({
      ...createMonitorDto,
      user: { id: userId } as any,
    });

    const savedMonitor = await this.monitorRepository.save(monitor);

    // Trigger the BullMQ producer
    if (savedMonitor.isActive) {
      await this.checkProducer.scheduleMonitor(savedMonitor);
    }
    return savedMonitor;
  }

  async findAll(userId: string): Promise<Monitor[]> {
    return await this.monitorRepository.find({
      where: { user: { id: userId } },
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string, userId: string): Promise<Monitor> {
    const monitor = await this.monitorRepository.findOne({
      where: { id, user: { id: userId } },
    });
    if (!monitor) {
      throw new NotFoundException(`Monitor with ID "${id}" not found`);
    }
    return monitor;
  }

  // 🚀 Step 5.4: Worker lookup method (bypasses userId filter since worker is system-level)
  async findOneForWorker(id: string): Promise<Monitor> {
    const monitor = await this.monitorRepository.findOneBy({ id });
    if (!monitor) {
      throw new NotFoundException(`Monitor with ID "${id}" not found`);
    }
    return monitor;
  }

  async update(
    id: string,
    userId: string,
    updateMonitorDto: UpdateMonitorDto,
  ): Promise<Monitor> {
    const monitor = await this.findOne(id, userId);

    if (updateMonitorDto.url) {
      await assertSafeUrl(updateMonitorDto.url);
    }

    Object.assign(monitor, updateMonitorDto);
    const savedMonitor = await this.monitorRepository.save(monitor);

    if (savedMonitor.isActive) {
      await this.checkProducer.scheduleMonitor(savedMonitor);
    } else {
      await this.checkProducer.removeMonitor(savedMonitor.id);
    }
    return savedMonitor;
  }

  // 5. Delete monitor scoped to authenticated user
  async remove(id: string, userId: string): Promise<{ message: string }> {
    const monitor = await this.findOne(id, userId);
    await this.checkProducer.removeMonitor(monitor.id);
    await this.monitorRepository.remove(monitor);
    return { message: `Monitor "${monitor.name}" successfully deleted` };
  }

  // 6. Execute an on-demand health check and save time-series check row
  async runCheck(id: string, userId: string): Promise<Check> {
    const monitor = await this.findOne(id, userId);

    await assertSafeUrl(monitor.url);

    const strategy = this.strategyResolver.resolve(monitor.type);
    const result = await strategy.execute(monitor);

    const check = this.checkRepository.create({
      monitor: { id: monitor.id } as any,
      statusCode: result.statusCode,
      responseTimeMs: result.responseTimeMs,
      isUp: result.isUp,
      errorMessage: result.errorMessage,
    });

    const savedCheck = await this.checkRepository.save(check);

    const alert = await this.incidentService.evaluateCheckResult(
      monitor.id,
      result.isUp,
      result.errorMessage ?? null,
      result.statusCode ?? null,
      result.responseTimeMs,
    );

    if (alert) {
      try {
        await this.notificationQueue.add(
          NOTIFICATION_JOB,
          {
            monitorId: monitor.id,
            alert,
          },
          {
            removeOnComplete: true,
            removeOnFail: 50,
          },
        );
        this.logger.log(
          `[ON-DEMAND] Enqueued ${alert.type} alert to "${NOTIFICATION_QUEUE}" for "${monitor.name}"`,
        );
      } catch (queueError: any) {
        this.logger.error(
          `[ON-DEMAND] Failed to enqueue alert for "${monitor.id}"`,
          queueError.stack,
        );
      }
    }

    return savedCheck;
  }

  // 7. Get recent check history for a monitor (uses composite B-Tree index)
  async getMonitorChecks(
    id: string,
    userId: string,
    limit = 50,
  ): Promise<Check[]> {
    await this.findOne(id, userId);

    const safeLimit = Math.min(Math.max(limit, 1), 100);

    return await this.checkRepository.find({
      where: { monitor: { id } },
      order: { checkedAt: 'DESC' },
      take: safeLimit,
    });
  }

  // 🚀 Step 6.5: Create notification channel for a monitor (with SSRF guard on Webhooks)
  async createNotificationChannel(
    monitorId: string,
    userId: string,
    dto: CreateNotificationChannelDto,
  ): Promise<NotificationChannel> {
    const monitor = await this.findOne(monitorId, userId);

    // 🛡️ SSRF Guard: Prevent Stored SSRF when registering Webhook destinations
    if (dto.type === NotificationType.WEBHOOK) {
      await assertSafeUrl(dto.destination);
    }

    const channel = this.notificationChannelRepository.create({
      type: dto.type,
      destination: dto.destination,
      monitor,
    });

    try {
      return await this.notificationChannelRepository.save(channel);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error as any).code === '23505'
      ) {
        throw new ConflictException(
          'This notification channel is already configured for this monitor',
        );
      }
      throw new InternalServerErrorException(
        'Failed to create notification channel',
      );
    }
  }

  // 🚀 Step 6.5: List notification channels for a monitor
  async getNotificationChannels(
    monitorId: string,
    userId: string,
  ): Promise<NotificationChannel[]> {
    await this.findOne(monitorId, userId);

    return await this.notificationChannelRepository.find({
      where: { monitor: { id: monitorId } },
      order: { createdAt: 'DESC' },
    });
  }

  // 🚀 Step 6.5: Remove a notification channel from a monitor
  async removeNotificationChannel(
    monitorId: string,
    channelId: string,
    userId: string,
  ): Promise<{ message: string }> {
    await this.findOne(monitorId, userId);

    const channel = await this.notificationChannelRepository.findOne({
      where: { id: channelId, monitor: { id: monitorId } },
    });

    if (!channel) {
      throw new NotFoundException(
        `Notification channel with ID "${channelId}" not found for this monitor`,
      );
    }

    await this.notificationChannelRepository.remove(channel);
    return { message: 'Notification channel deleted successfully' };
  }
}

import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, NotFoundException } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CHECK_QUEUE,
  NOTIFICATION_QUEUE,
  NOTIFICATION_JOB,
  CheckJobData,
  NotificationJobData,
} from './constants/queue.constants.js';
import { MonitorsService } from './monitors.service.js';
import { CheckStrategyResolver } from './strategies/check-strategy.resolver.js';
import { Check } from './entities/check.entity.js';
import { assertSafeUrl } from './utils/ssrf-guard.js';
import { IncidentService } from './incident.service.js';

@Processor(CHECK_QUEUE, { concurrency: 5 })
export class CheckProcessor extends WorkerHost {
  private readonly logger = new Logger(CheckProcessor.name);

  constructor(
    private readonly monitorsService: MonitorsService,
    private readonly strategyResolver: CheckStrategyResolver,
    private readonly incidentService: IncidentService,
    @InjectRepository(Check)
    private readonly checkRepository: Repository<Check>,
    @InjectQueue(NOTIFICATION_QUEUE)
    private readonly notificationQueue: Queue<NotificationJobData>,
  ) {
    super();
  }

  async process(job: Job<CheckJobData>): Promise<void> {
    const { monitorId } = job.data;
    let monitor;
    try {
      monitor = await this.monitorsService.findOneForWorker(monitorId);
    } catch (error) {
      if (error instanceof NotFoundException) {
        this.logger.warn(
          `[WORKER] Monitor "${monitorId}" is deleted. Skipping.`,
        );
        return;
      }
      throw error;
    }
    if (!monitor.isActive) {
      this.logger.debug(
        `[WORKER] Monitor "${monitor.name}" is paused. Skipping.`,
      );
      return;
    }

    // Execute the check
    await assertSafeUrl(monitor.url);
    const strategy = this.strategyResolver.resolve(monitor.type);
    const result = await strategy.execute(monitor);

    try {
      const check = this.checkRepository.create({
        monitor: { id: monitor.id } as any,
        statusCode: result.statusCode,
        responseTimeMs: result.responseTimeMs,
        isUp: result.isUp,
        errorMessage: result.errorMessage,
      });
      await this.checkRepository.save(check);

      this.logger.log(
        `[WORKER] Check completed for "${monitor.name}" - ${result.isUp ? 'UP' : 'DOWN'} (${result.responseTimeMs}ms, status: ${result.statusCode ?? 'N/A'})`,
      );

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
            `[WORKER] Enqueued ${alert.type} alert to "${NOTIFICATION_QUEUE}" for "${monitor.name}"`,
          );
        } catch (queueError: any) {
          this.logger.error(
            `[WORKER] Failed to enqueue alert to notification queue for "${monitorId}". Alert lost.`,
            queueError.stack,
          );
        }
      }
    } catch (dbError: any) {
      this.logger.error(
        `[WORKER] Database save or incident evaluation failed for "${monitorId}"`,
        dbError.stack,
      );
      throw dbError;
    }
  }
}

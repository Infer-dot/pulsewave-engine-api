import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { Incident, IncidentStatus } from './entities/incident.entity.js';
import { Monitor } from './entities/monitor.entity.js';

export interface AlertPayload {
  monitorId: string;
  monitorName: string;
  url: string;
  type: 'OUTAGE' | 'RECOVERY';
  status: IncidentStatus;
  statusCode: number | null;
  responseTimeMs: number;
  errorMessage: string | null;
  startedAt: Date;
  resolvedAt: Date | null;
  durationMs: number | null;
  failureCount: number;
}

@Injectable()
export class IncidentService {
  private readonly logger = new Logger(IncidentService.name);
  public static readonly OUTAGE_THRESHOLD = 3;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Incident)
    private readonly incidentRepository: Repository<Incident>,
    @InjectRepository(Monitor)
    private readonly monitorRepository: Repository<Monitor>,
  ) {}

  /**
   * Evaluates a completed check result against the active incident state machine.
   * Completely wrapped in an ACID database transaction to ensure state consistency.
   *
   * Transitions:
   * - !isUp & No Incident -> SUSPECTED_DOWN (failureCount = 1) -> No Alert
   * - !isUp & SUSPECTED_DOWN & failureCount < 3 -> increment failureCount -> No Alert
   * - !isUp & SUSPECTED_DOWN & failureCount >= 3 -> CONFIRMED_DOWN -> Dispatches OUTAGE Alert
   * - !isUp & CONFIRMED_DOWN -> increment failureCount, update rootCause -> Throttled (No repeated Alert)
   * - isUp & SUSPECTED_DOWN -> RESOLVED -> No Alert (False alarm recovered before confirmation)
   * - isUp & CONFIRMED_DOWN -> RESOLVED -> Dispatches RECOVERY Alert
   * - isUp & No Incident -> HEALTHY -> No Alert
   */
  async evaluateCheckResult(
    monitorId: string,
    isUp: boolean,
    errorMessage: string | null,
    statusCode: number | null,
    responseTimeMs: number,
  ): Promise<AlertPayload | null> {
    return this.dataSource.transaction(async (manager) => {
      const monitor = await manager.findOne(Monitor, {
        where: { id: monitorId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!monitor) {
        this.logger.warn(
          `[INCIDENT] Monitor "${monitorId}" not found during incident evaluation. Skipping.`,
        );
        return null;
      }

      const activeIncident = await manager.findOne(Incident, {
        where: {
          monitor: { id: monitorId },
          resolvedAt: IsNull(),
        },
        order: { startedAt: 'DESC' },
      });

      if (!isUp) {
        // --- TARGET IS DOWN ---
        if (!activeIncident) {
          // First failure: Enter SUSPECTED_DOWN state
          const newIncident = manager.create(Incident, {
            monitor: { id: monitor.id } as any,
            status: IncidentStatus.SUSPECTED_DOWN,
            failureCount: 1,
            rootCause: errorMessage,
            startedAt: new Date(),
          });
          await manager.save(Incident, newIncident);

          this.logger.debug(
            `[INCIDENT] Monitor "${monitor.name}" (${monitor.id}) entered SUSPECTED_DOWN (failure 1/${IncidentService.OUTAGE_THRESHOLD}).`,
          );
          return null;
        }

        if (activeIncident.status === IncidentStatus.SUSPECTED_DOWN) {
          activeIncident.failureCount += 1;
          activeIncident.rootCause = errorMessage;

          if (activeIncident.failureCount >= IncidentService.OUTAGE_THRESHOLD) {
            // Threshold reached: Transition to CONFIRMED_DOWN
            activeIncident.status = IncidentStatus.CONFIRMED_DOWN;
            await manager.save(Incident, activeIncident);

            this.logger.warn(
              `[INCIDENT] Outage CONFIRMED for monitor "${monitor.name}" (${monitor.id}) after ${activeIncident.failureCount} consecutive failures.`,
            );

            return {
              monitorId: monitor.id,
              monitorName: monitor.name,
              url: monitor.url,
              type: 'OUTAGE',
              status: IncidentStatus.CONFIRMED_DOWN,
              statusCode,
              responseTimeMs,
              errorMessage,
              startedAt: activeIncident.startedAt,
              resolvedAt: null,
              durationMs: null,
              failureCount: activeIncident.failureCount,
            };
          }

          // Still under threshold: remain in SUSPECTED_DOWN without alerting
          await manager.save(Incident, activeIncident);
          this.logger.debug(
            `[INCIDENT] Monitor "${monitor.name}" still SUSPECTED_DOWN (failure ${activeIncident.failureCount}/${IncidentService.OUTAGE_THRESHOLD}).`,
          );
          return null;
        }

        if (activeIncident.status === IncidentStatus.CONFIRMED_DOWN) {
          // Ongoing confirmed outage: update failure counter & root cause silently (throttling duplicate alerts)
          activeIncident.failureCount += 1;
          activeIncident.rootCause = errorMessage;
          await manager.save(Incident, activeIncident);

          this.logger.debug(
            `[INCIDENT] Ongoing CONFIRMED_DOWN for monitor "${monitor.name}" (total failures: ${activeIncident.failureCount}). Alert suppressed.`,
          );
          return null;
        }
      } else {
        // --- TARGET IS UP ---
        if (!activeIncident) {
          // System was healthy and remains healthy
          return null;
        }

        const now = new Date();
        const startedAtMs = new Date(activeIncident.startedAt).getTime();
        const durationMs = now.getTime() - startedAtMs;

        const priorStatus = activeIncident.status;
        activeIncident.resolvedAt = now;
        activeIncident.durationMs = durationMs;
        activeIncident.status = IncidentStatus.RESOLVED;
        await manager.save(Incident, activeIncident);

        if (priorStatus === IncidentStatus.CONFIRMED_DOWN) {
          // Outage was confirmed: Dispatch RECOVERY Alert
          this.logger.log(
            `[INCIDENT] Monitor "${monitor.name}" (${monitor.id}) RECOVERED after ${durationMs}ms of downtime.`,
          );

          return {
            monitorId: monitor.id,
            monitorName: monitor.name,
            url: monitor.url,
            type: 'RECOVERY',
            status: IncidentStatus.RESOLVED,
            statusCode,
            responseTimeMs,
            errorMessage: null,
            startedAt: activeIncident.startedAt,
            resolvedAt: now,
            durationMs,
            failureCount: activeIncident.failureCount,
          };
        }

        // Prior status was SUSPECTED_DOWN: False alarm recovered before hitting threshold
        this.logger.debug(
          `[INCIDENT] Monitor "${monitor.name}" recovered from SUSPECTED_DOWN (false alarm, ${activeIncident.failureCount} transient failures). No alert dispatched.`,
        );
        return null;
      }

      return null;
    });
  }

  /**
   * Retrieves active (unresolved) incident for a monitor, if any.
   */
  async getActiveIncident(monitorId: string): Promise<Incident | null> {
    return this.incidentRepository.findOne({
      where: {
        monitor: { id: monitorId },
        resolvedAt: IsNull(),
      },
      order: { startedAt: 'DESC' },
    });
  }

  /**
   * Retrieves incident history for a monitor, verifying monitor ownership.
   */
  async getIncidentsForMonitor(
    monitorId: string,
    userId: string,
    limit = 50,
  ): Promise<Incident[]> {
    const monitor = await this.monitorRepository.findOne({
      where: { id: monitorId, user: { id: userId } },
    });

    if (!monitor) {
      throw new NotFoundException(`Monitor with ID "${monitorId}" not found`);
    }

    const safeLimit = Math.min(Math.max(limit, 1), 100);

    return this.incidentRepository.find({
      where: { monitor: { id: monitorId } },
      order: { startedAt: 'DESC' },
      take: safeLimit,
    });
  }
}

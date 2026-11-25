import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Monitor } from './monitor.entity.js';

export enum IncidentStatus {
  HEALTHY = 'HEALTHY',
  SUSPECTED_DOWN = 'SUSPECTED_DOWN',
  CONFIRMED_DOWN = 'CONFIRMED_DOWN',
  RESOLVED = 'RESOLVED',
}

@Entity('incidents')
@Index(['monitor'])
@Index(['status'])
export class Incident {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'enum',
    enum: IncidentStatus,
    default: IncidentStatus.SUSPECTED_DOWN,
  })
  status: IncidentStatus;

  // 🚀 Step 6.1: Track consecutive failure count before confirming outage
  @Column({ type: 'int', default: 1 })
  failureCount: number;

  // 🚀 Step 6.1: Last recorded error message or failure reason
  @Column({ type: 'text', nullable: true })
  rootCause: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  startedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  // 🚀 Step 6.1: Total outage duration in milliseconds (computed on RESOLVED)
  @Column({ type: 'integer', nullable: true })
  durationMs: number | null;

  @ManyToOne(() => Monitor, (monitor) => monitor.incidents, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'monitor_id' })
  monitor: Relation<Monitor>;
}

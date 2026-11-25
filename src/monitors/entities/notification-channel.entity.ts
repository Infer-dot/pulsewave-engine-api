import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Monitor } from './monitor.entity.js';

export enum NotificationType {
  WEBHOOK = 'WEBHOOK',
  EMAIL = 'EMAIL',
}

@Entity('notification_channels')
@Index(['monitor'])
@Index(['monitor', 'type', 'destination'], { unique: true })
export class NotificationChannel {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'enum',
    enum: NotificationType,
    default: NotificationType.WEBHOOK,
  })
  type: NotificationType;

  // Webhook URL or Email address destination
  @Column({ type: 'varchar', length: 1024 })
  destination: string;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @ManyToOne(() => Monitor, (monitor) => monitor.notificationChannels, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'monitor_id' })
  monitor: Relation<Monitor>;
}

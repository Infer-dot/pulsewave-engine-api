import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MonitorsModule } from './monitors/monitors.module.js';
import { CheckProcessor } from './monitors/check.processor.js';
import { NotificationProcessor } from './monitors/notification.processor.js';

@Module({
  imports: [ConfigModule, MonitorsModule],
  providers: [CheckProcessor, NotificationProcessor],
})
export class WorkerModule {}

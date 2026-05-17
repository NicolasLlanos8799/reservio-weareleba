import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUES } from '../queue/queue.contracts';
import { NotificationService } from './notification.service';

@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.NOTIFICATIONS })],
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationModule {}

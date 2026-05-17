import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUES, QUEUE_DEFAULTS, BookingEventListener } from './queue.contracts';
import { NotificationWorker } from './workers/notification.worker';
import { CleanupWorker } from './workers/cleanup.worker';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: QUEUES.PAYMENTS,      defaultJobOptions: QUEUE_DEFAULTS[QUEUES.PAYMENTS] },
      { name: QUEUES.NOTIFICATIONS, defaultJobOptions: QUEUE_DEFAULTS[QUEUES.NOTIFICATIONS] },
      { name: QUEUES.REMINDERS,     defaultJobOptions: QUEUE_DEFAULTS[QUEUES.REMINDERS] },
      { name: QUEUES.CLEANUP,       defaultJobOptions: QUEUE_DEFAULTS[QUEUES.CLEANUP] },
      { name: QUEUES.WEBHOOKS,      defaultJobOptions: QUEUE_DEFAULTS[QUEUES.WEBHOOKS] },
    ),
  ],
  providers: [BookingEventListener, NotificationWorker, CleanupWorker],
  exports: [BullModule],
})
export class QueueModule {}

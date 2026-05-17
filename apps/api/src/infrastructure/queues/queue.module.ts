import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_BOOKING, QUEUE_NOTIFICATION, QUEUE_PAYMENT } from './queue.constants';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: QUEUE_BOOKING },
      { name: QUEUE_NOTIFICATION },
      { name: QUEUE_PAYMENT },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}

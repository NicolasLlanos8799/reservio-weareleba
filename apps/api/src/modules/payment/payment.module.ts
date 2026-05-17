import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PaymentService } from './payment.service';
import { QUEUES } from '../queue/queue.contracts';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: QUEUES.NOTIFICATIONS },
    ),
  ],
  providers: [PaymentService],
  exports: [PaymentService],
})
export class PaymentModule {}

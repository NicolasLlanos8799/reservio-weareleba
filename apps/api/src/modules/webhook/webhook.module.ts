import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { StripeWebhookService } from './stripe-webhook.service';
import { QUEUES } from '../queue/queue.contracts';

@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.WEBHOOKS })],
  providers: [StripeWebhookService],
  exports: [StripeWebhookService],
})
export class WebhookModule {}

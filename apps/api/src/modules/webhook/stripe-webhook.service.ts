import {
  Injectable, BadRequestException,
  UnprocessableEntityException, Logger,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { RedisService } from '@/shared/redis/redis.service';
import { PaymentService } from '@/modules/payment/payment.service';
import { QUEUES, WebhookJob } from '@/modules/queue/queue.contracts';

// Stripe event types this handler processes
const HANDLED_EVENTS = new Set([
  'payment_intent.succeeded',
  'payment_intent.payment_failed',
  'charge.refunded',
]);

const IDEMPOTENCY_TTL = 86_400;    // 24 h — matches Stripe retry window
const IDEM_KEY_PREFIX  = 'stripe:event:';

@Injectable()
export class StripeWebhookService {
  private readonly stripe: Stripe;
  private readonly webhookSecret: string;
  private readonly logger = new Logger(StripeWebhookService.name);

  constructor(
    private readonly config:  ConfigService,
    private readonly redis:   RedisService,
    private readonly payment: PaymentService,
    @InjectQueue(QUEUES.WEBHOOKS) private readonly webhookQueue: Queue,
  ) {
    this.stripe = new Stripe(this.config.getOrThrow('STRIPE_SECRET_KEY'), {
      apiVersion: '2025-08-27.basil',
    });
    this.webhookSecret = this.config.getOrThrow('STRIPE_WEBHOOK_SECRET');
  }

  // ─── Entry point: called by WebhookController with raw body ──────────────

  async handleStripeWebhook(rawBody: Buffer, signature: string): Promise<void> {
    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    } catch (err) {
      this.logger.warn(`Webhook signature verification failed: ${(err as Error).message}`);
      throw new BadRequestException('Invalid webhook signature');
    }

    // Silently discard unhandled event types — Stripe sends many
    if (!HANDLED_EVENTS.has(event.type)) return;

    // Idempotency: SETNX — first writer wins; duplicates are discarded
    const idemKey = `${IDEM_KEY_PREFIX}${event.id}`;
    const acquired = await this.redis.setnx(idemKey, '1', IDEMPOTENCY_TTL);

    if (!acquired) {
      this.logger.debug(`Duplicate Stripe event ${event.id} — discarded`);
      return;
    }

    // Dispatch to webhook queue for async processing (respond fast to Stripe)
    await this.webhookQueue.add(event.type, {
      source:    'stripe',
      eventId:   event.id,
      eventType: event.type,
      payload:   event.data.object as unknown as Record<string, unknown>,
    } satisfies WebhookJob);
  }

  // ─── Queue processor delegates back here for actual business logic ────────
  // Called by WebhookWorker after dequeue

  async processWebhookJob(job: WebhookJob): Promise<void> {
    switch (job.eventType) {
      case 'payment_intent.succeeded':
        await this.payment.confirmPayment(
          (job.payload as { id: string }).id,
        );
        break;

      case 'payment_intent.payment_failed':
        await this.payment.handlePaymentFailed(
          (job.payload as { id: string }).id,
        );
        break;

      case 'charge.refunded':
        // Refund initiated via Stripe Dashboard or API — sync status only
        // Full refund flow is triggered by bookingService.cancelBooking → payment.refundPayment
        this.logger.log(`Charge refunded event acknowledged: ${job.eventId}`);
        break;

      default:
        throw new UnprocessableEntityException(`Unhandled webhook type: ${job.eventType}`);
    }
  }
}

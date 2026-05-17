import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/shared/prisma/prisma.service';
import { AvailabilityService } from '@/modules/availability/availability.service';
import { QUEUES, NotificationJob, WebhookJob } from '@/modules/queue/queue.contracts';
import { StripeWebhookService } from '@/modules/webhook/stripe-webhook.service';

const PENDING_EXPIRY_MINUTES = 15;

// ─── Cleanup worker — expiry + webhook dispatch ───────────────────────────────

@Processor(QUEUES.CLEANUP, { concurrency: 1 })
export class CleanupWorker extends WorkerHost {
  private readonly logger = new Logger(CleanupWorker.name);

  constructor(
    private readonly prisma:        PrismaService,
    private readonly availability:  AvailabilityService,
    @InjectQueue(QUEUES.NOTIFICATIONS) private readonly notifications: Queue,
  ) {
    super();
  }

  async process(job: Job<{ type: string }>): Promise<void> {
    switch (job.data.type) {
      case 'EXPIRE_PENDING': return this.expirePendingBookings();
      default: this.logger.warn(`Unknown cleanup job type: ${job.data.type}`);
    }
  }

  // Runs every 5 min via cron — expire PENDING_PAYMENT bookings older than 15 min
  private async expirePendingBookings(): Promise<void> {
    const cutoff = new Date(Date.now() - PENDING_EXPIRY_MINUTES * 60_000);

    const expired = await this.prisma.booking.findMany({
      where: {
        status:    'PENDING_PAYMENT',
        createdAt: { lt: cutoff },
      },
      include: { staff: { include: { tenant: { select: { timezone: true } } } } },
    });

    if (!expired.length) return;

    // Bulk-cancel in a single UPDATE … WHERE id IN (...)
    await this.prisma.booking.updateMany({
      where: { id: { in: expired.map(b => b.id) } },
      data:  { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: 'Payment timeout' },
    });

    // Invalidate availability cache for each affected staff × date
    await Promise.allSettled(
      expired.map(b =>
        this.availability.invalidate(
          b.tenantId,
          b.staffId,
          b.serviceStartAt,
          b.staff.tenant.timezone,
        ),
      ),
    );

    this.logger.log(`Expired ${expired.length} pending bookings`);
  }
}

// ─── Webhook worker — processes Stripe events from webhooks queue ─────────────

@Processor(QUEUES.WEBHOOKS, { concurrency: 3 })
export class WebhookWorker extends WorkerHost {
  private readonly logger = new Logger(WebhookWorker.name);

  constructor(private readonly stripeWebhook: StripeWebhookService) {
    super();
  }

  async process(job: Job<WebhookJob>): Promise<void> {
    this.logger.debug(`Processing webhook ${job.data.eventId} (${job.data.eventType})`);
    await this.stripeWebhook.processWebhookJob(job.data);
  }
}

// ─── Cron scheduler — enqueues cleanup jobs on a fixed schedule ──────────────
// NestJS @Cron is avoided here; BullMQ repeat jobs survive restarts.

@Injectable()
export class CleanupScheduler implements OnModuleInit {
  constructor(@InjectQueue(QUEUES.CLEANUP) private readonly cleanup: Queue) {}

  async onModuleInit(): Promise<void> {
    // Remove stale repeat jobs from previous deployments before re-registering
    const existing = await this.cleanup.getRepeatableJobs();
    await Promise.all(existing.map(j => this.cleanup.removeRepeatableByKey(j.key)));

    await this.cleanup.add(
      'expire-pending',
      { type: 'EXPIRE_PENDING' },
      {
        repeat: { pattern: '*/5 * * * *' },  // every 5 min
        jobId:  'cron:expire-pending',
      },
    );
  }
}

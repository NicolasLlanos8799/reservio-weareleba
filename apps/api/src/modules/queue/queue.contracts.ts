import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { OnEvent } from '@nestjs/event-emitter';
import { Queue } from 'bullmq';
import { Booking } from '@prisma/client';

// ─── Queue names ──────────────────────────────────────────────────────────────

export const QUEUES = {
  PAYMENTS:      'payments',
  NOTIFICATIONS: 'notifications',
  REMINDERS:     'reminders',
  CLEANUP:       'cleanup',
  WEBHOOKS:      'webhooks',
} as const;

// ─── Job payload contracts ────────────────────────────────────────────────────

export interface PaymentJob {
  type: 'INITIATE' | 'CANCEL_INTENT';
  bookingId: string;
  tenantId:  string;
}

export type NotificationType =
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_RESCHEDULED'
  | 'BOOKING_REQUEST'
  | 'REMINDER_24H'
  | 'REMINDER_1H'
  | 'PAYMENT_FAILED';

export interface NotificationJob {
  type:      NotificationType;
  bookingId: string;
  tenantId:  string;
}

export interface ReminderJob {
  bookingId: string;
  tenantId:  string;
  type:      'REMINDER_24H' | 'REMINDER_1H';
}

export interface WebhookJob {
  source:    'stripe';
  eventId:   string;
  eventType: string;
  payload:   Record<string, unknown>;
}

// ─── Per-queue BullMQ options ─────────────────────────────────────────────────
// Import and spread into BullModule.registerQueue({ name, defaultJobOptions })

export const QUEUE_DEFAULTS = {
  [QUEUES.PAYMENTS]: {
    attempts: 3,
    backoff: { type: 'exponential' as const, delay: 5_000 },
    removeOnComplete: { count: 200 },
    removeOnFail:     { count: 1_000 },
  },
  [QUEUES.NOTIFICATIONS]: {
    attempts: 5,
    backoff: { type: 'exponential' as const, delay: 2_000 },
    removeOnComplete: { count: 500 },
    removeOnFail:     { count: 2_000 },
  },
  [QUEUES.REMINDERS]: {
    attempts: 3,
    backoff: { type: 'exponential' as const, delay: 10_000 },
    removeOnComplete: { count: 200 },
    removeOnFail:     { count: 500 },
  },
  [QUEUES.WEBHOOKS]: {
    attempts: 5,
    backoff: { type: 'exponential' as const, delay: 3_000 },
    removeOnComplete: { count: 1_000 },
    removeOnFail:     { count: 5_000 },
  },
  [QUEUES.CLEANUP]: {
    attempts: 1,
    removeOnComplete: { count: 20 },
    removeOnFail:     { count: 100 },
  },
} satisfies Record<string, object>;

// ─── Event → Queue bridge ─────────────────────────────────────────────────────
// Listens to domain events emitted by BookingService and fans out to BullMQ.

@Injectable()
export class BookingEventListener {
  constructor(
    @InjectQueue(QUEUES.PAYMENTS)      private readonly payments:      Queue,
    @InjectQueue(QUEUES.NOTIFICATIONS) private readonly notifications: Queue,
    @InjectQueue(QUEUES.REMINDERS)     private readonly reminders:     Queue,
  ) {}

  @OnEvent('booking.created')
  async onCreated({ booking }: { booking: Booking }): Promise<void> {
    await Promise.all([
      this.payments.add('initiate', {
        type: 'INITIATE', bookingId: booking.id, tenantId: booking.tenantId,
      } satisfies PaymentJob),
      this.notifications.add('request', {
        type: 'BOOKING_REQUEST', bookingId: booking.id, tenantId: booking.tenantId,
      } satisfies NotificationJob),
    ]);
  }

  @OnEvent('booking.confirmed')
  async onConfirmed({ booking }: { booking: Booking }): Promise<void> {
    await this.notifications.add('confirmed', {
      type: 'BOOKING_CONFIRMED', bookingId: booking.id, tenantId: booking.tenantId,
    } satisfies NotificationJob);

    // Schedule delayed reminder jobs; deduplication prevents duplicates on retry
    const now = Date.now();
    const svcStart = new Date(booking.serviceStartAt).getTime();

    const reminders: Array<{ name: string; type: ReminderJob['type']; delay: number }> = [
      { name: '24h', type: 'REMINDER_24H', delay: svcStart - now - 24 * 3_600_000 },
      { name: '1h',  type: 'REMINDER_1H',  delay: svcStart - now -      3_600_000 },
    ];

    for (const { name, type, delay } of reminders) {
      if (delay <= 0) continue;
      await this.reminders.add(
        name,
        { bookingId: booking.id, tenantId: booking.tenantId, type } satisfies ReminderJob,
        { delay, jobId: `reminder:${booking.id}:${name}` },
      );
    }
  }

  @OnEvent('booking.cancelled')
  async onCancelled({ booking }: { booking: Booking }): Promise<void> {
    // Remove pending reminders — BullMQ jobId allows targeted removal
    await Promise.allSettled([
      this.reminders.remove(`reminder:${booking.id}:24h`),
      this.reminders.remove(`reminder:${booking.id}:1h`),
    ]);
    await this.notifications.add('cancelled', {
      type: 'BOOKING_CANCELLED', bookingId: booking.id, tenantId: booking.tenantId,
    } satisfies NotificationJob);
  }

  @OnEvent('booking.rescheduled')
  async onRescheduled({ booking }: { booking: Booking }): Promise<void> {
    // Cancel old reminders; onConfirmed will re-schedule from new time
    await Promise.allSettled([
      this.reminders.remove(`reminder:${booking.id}:24h`),
      this.reminders.remove(`reminder:${booking.id}:1h`),
    ]);
    await this.notifications.add('rescheduled', {
      type: 'BOOKING_RESCHEDULED', bookingId: booking.id, tenantId: booking.tenantId,
    } satisfies NotificationJob);
    await this.onConfirmed({ booking });
  }
}

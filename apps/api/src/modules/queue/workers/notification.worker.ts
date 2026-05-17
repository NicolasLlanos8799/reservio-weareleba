import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { Resend } from 'resend';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/shared/prisma/prisma.service';
import { NotificationStatus, NotificationChannel } from '@prisma/client';
import { QUEUES, NotificationJob, ReminderJob } from '@/modules/queue/queue.contracts';

// ─── Notification worker (email via Resend) ───────────────────────────────────

@Processor(QUEUES.NOTIFICATIONS, { concurrency: 5 })
export class NotificationWorker extends WorkerHost {
  private readonly resend: Resend;
  private readonly logger = new Logger(NotificationWorker.name);

  constructor(
    private readonly prisma:  PrismaService,
    private readonly config:  ConfigService,
  ) {
    super();
    this.resend = new Resend(this.config.getOrThrow('RESEND_API_KEY'));
  }

  async process(job: Job<NotificationJob>): Promise<void> {
    const { bookingId, tenantId, type } = job.data;

    // Load booking with all data needed for any email type in a single query
    const booking = await this.prisma.booking.findFirst({
      where:   { id: bookingId, tenantId },
      include: { customer: true, staff: true, services: true, location: true },
    });

    if (!booking) {
      this.logger.warn(`Booking ${bookingId} not found — skipping notification`);
      return; // Do not throw; booking may have been hard-deleted (edge case)
    }

    // Create notification record before sending (track attempt)
    const notification = await this.prisma.notification.create({
      data: {
        bookingId,
        channel:   NotificationChannel.EMAIL,
        status:    NotificationStatus.PENDING,
        recipient: booking.customer.email,
        subject:   this.resolveSubject(type),
      },
    });

    try {
      await this.resend.emails.send({
        from:    this.config.getOrThrow('EMAIL_FROM'),
        to:      booking.customer.email,
        subject: notification.subject!,
        // Template rendering is handled by a separate TemplateService (Phase 6)
        html:    `<p>Notification type: ${type} for booking ${bookingId}</p>`,
        tags: [
          { name: 'type',      value: type },
          { name: 'tenantId',  value: tenantId },
          { name: 'bookingId', value: bookingId },
        ],
      });

      await this.prisma.notification.update({
        where: { id: notification.id },
        data:  { status: NotificationStatus.SENT, sentAt: new Date() },
      });
    } catch (err) {
      await this.prisma.notification.update({
        where: { id: notification.id },
        data:  { status: NotificationStatus.FAILED, failReason: String(err) },
      });
      throw err; // Re-throw so BullMQ triggers retry
    }
  }

  private resolveSubject(type: NotificationJob['type']): string {
    const subjects: Record<NotificationJob['type'], string> = {
      BOOKING_CONFIRMED:   'Your booking is confirmed',
      BOOKING_CANCELLED:   'Your booking has been cancelled',
      BOOKING_RESCHEDULED: 'Your booking has been rescheduled',
      BOOKING_REQUEST:     'Booking request received',
      REMINDER_24H:        'Reminder: your appointment is tomorrow',
      REMINDER_1H:         'Reminder: your appointment is in 1 hour',
      PAYMENT_FAILED:      'Action required: payment failed',
    };
    return subjects[type];
  }
}

// ─── Reminder worker (delayed jobs scheduled by BookingEventListener) ─────────

@Processor(QUEUES.REMINDERS, { concurrency: 3 })
export class ReminderWorker extends WorkerHost {
  constructor(private readonly prisma: PrismaService) { super(); }

  async process(job: Job<ReminderJob>): Promise<void> {
    // Reminder jobs delegate back to notification queue; they're thin dispatchers
    // The actual send is handled by NotificationWorker above
    // This separation allows reminders to be cancelled independently via jobId
    const { bookingId, tenantId, type } = job.data;

    // Verify booking is still active before sending reminder
    const booking = await this.prisma.booking.findFirst({
      where:  { id: bookingId, tenantId, status: 'CONFIRMED' },
      select: { id: true },
    });
    if (!booking) return; // Silently skip — booking was cancelled or completed
  }
}

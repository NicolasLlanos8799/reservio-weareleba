import {
  Injectable, ConflictException,
  UnprocessableEntityException, Logger,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import Stripe from 'stripe';
import { PrismaService } from '@/shared/prisma/prisma.service';
import { BookingStatus, PaymentStatus } from '@prisma/client';
import { QUEUES, NotificationJob } from '@/modules/queue/queue.contracts';

@Injectable()
export class PaymentService {
  private readonly stripe: Stripe;
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly prisma:  PrismaService,
    private readonly config:  ConfigService,
    private readonly events:  EventEmitter2,
    @InjectQueue(QUEUES.NOTIFICATIONS) private readonly notifications: Queue,
  ) {
    this.stripe = new Stripe(this.config.getOrThrow('STRIPE_SECRET_KEY'), {
      apiVersion: '2025-08-27.basil',
    });
  }

  // ─── Initiate — idempotent: returns existing intent if already created ───

  async initiatePayment(bookingId: string, tenantId: string): Promise<string> {
    const booking = await this.prisma.booking.findFirstOrThrow({
      where: { id: bookingId, tenantId },
      include: { payment: true, customer: true },
    });

    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      throw new ConflictException(`Booking is not awaiting payment (status: ${booking.status})`);
    }

    // Return existing intent if already created (idempotent retry-safe)
    if (booking.payment?.stripePaymentIntentId) {
      const existing = await this.stripe.paymentIntents.retrieve(
        booking.payment.stripePaymentIntentId,
      );
      return existing.client_secret!;
    }

    const intent = await this.stripe.paymentIntents.create({
      amount:   Math.round(Number(booking.totalAmount) * 100),
      currency: booking.currency.toLowerCase(),
      metadata: { bookingId, tenantId },
      receipt_email: booking.customer.email,
    });

    await this.prisma.payment.upsert({
      where:  { bookingId },
      create: {
        bookingId,
        stripePaymentIntentId: intent.id,
        amount:   booking.totalAmount,
        currency: booking.currency,
        status:   PaymentStatus.PENDING,
      },
      update: { stripePaymentIntentId: intent.id },
    });

    return intent.client_secret!;
  }

  // ─── Confirm — called by webhook processor after payment_intent.succeeded ──

  async confirmPayment(paymentIntentId: string): Promise<void> {
    const payment = await this.prisma.payment.findFirst({
      where: { stripePaymentIntentId: paymentIntentId },
      include: { booking: true },
    });

    if (!payment) {
      this.logger.warn(`No payment found for intent ${paymentIntentId}`);
      return;
    }

    // Guard against double-confirmation (idempotent)
    if (payment.status === PaymentStatus.CAPTURED) return;
    if (payment.booking.status === BookingStatus.CONFIRMED) return;

    await this.prisma.$transaction([
      this.prisma.payment.update({
        where: { id: payment.id },
        data:  { status: PaymentStatus.CAPTURED },
      }),
      this.prisma.booking.update({
        where: { id: payment.bookingId },
        data:  { status: BookingStatus.CONFIRMED },
      }),
    ]);

    const confirmed = await this.prisma.booking.findUniqueOrThrow({
      where: { id: payment.bookingId },
    });

    this.events.emit('booking.confirmed', { booking: confirmed });
  }

  // ─── Failed — called by webhook processor after payment_intent.payment_failed

  async handlePaymentFailed(paymentIntentId: string): Promise<void> {
    const payment = await this.prisma.payment.findFirst({
      where: { stripePaymentIntentId: paymentIntentId },
    });
    if (!payment) return;

    await this.prisma.payment.update({
      where: { id: payment.id },
      data:  { status: PaymentStatus.FAILED },
    });

    await this.notifications.add('payment-failed', {
      type: 'PAYMENT_FAILED',
      bookingId: payment.bookingId,
      tenantId:  (await this.prisma.booking.findUniqueOrThrow({
        where: { id: payment.bookingId }, select: { tenantId: true },
      })).tenantId,
    } satisfies NotificationJob);
  }

  // ─── Refund ───────────────────────────────────────────────────────────────

  async refundPayment(bookingId: string, amountCents?: number): Promise<void> {
    const payment = await this.prisma.payment.findUniqueOrThrow({ where: { bookingId } });

    if (!payment.stripePaymentIntentId) {
      throw new UnprocessableEntityException('No payment intent associated with this booking');
    }
    if (payment.status !== PaymentStatus.CAPTURED) {
      throw new ConflictException(`Cannot refund payment with status ${payment.status}`);
    }

    const refund = await this.stripe.refunds.create({
      payment_intent: payment.stripePaymentIntentId,
      ...(amountCents ? { amount: amountCents } : {}),
    });

    const refundedAmount = (refund.amount / 100).toFixed(2);
    const isFull = !amountCents;

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status:         isFull ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
        refundedAmount: refundedAmount,
      },
    });
  }
}

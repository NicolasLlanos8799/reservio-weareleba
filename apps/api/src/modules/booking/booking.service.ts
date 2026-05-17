import {
  Injectable, NotFoundException, ConflictException,
  BadRequestException, UnprocessableEntityException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma, Booking, BookingStatus } from '@prisma/client';
import { addMinutes } from 'date-fns';
import { PrismaService } from '@/shared/prisma/prisma.service';
import { RedisService } from '@/shared/redis/redis.service';
import { AvailabilityService } from '@/modules/availability/availability.service';
import { utcToLocalDate, effectiveTimezone } from '@/shared/utils/date.util';
import {
  CreateBookingDto, RescheduleBookingDto, CancelBookingDto,
  ResolvedServiceDetails, BookingWindow, CANCELLABLE_STATUSES,
} from './booking.types';

// PostgreSQL exclusion constraint violation code
const PG_EXCLUSION_VIOLATION = '23P01';

@Injectable()
export class BookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly availability: AvailabilityService,
    private readonly events: EventEmitter2,
  ) {}

  // ─── Create ───────────────────────────────────────────────────────────────

  async createBooking(dto: CreateBookingDto): Promise<Booking> {
    // 1. Idempotency check — Redis first, then DB fallback
    const idemKey = `idem:${dto.tenantId}:${dto.idempotencyKey}`;
    const cached = await this.redis.get(idemKey);
    if (cached) return JSON.parse(cached);

    const existingByKey = await this.prisma.booking.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existingByKey) {
      await this.redis.setex(idemKey, 86400, JSON.stringify(existingByKey));
      return existingByKey;
    }

    // 2. Load and validate service + staff assignment (outside transaction — read-only)
    const service = await this.resolveService(dto.tenantId, dto.staffId, dto.serviceId);
    await this.assertCustomerExists(dto.tenantId, dto.customerId);

    // 3. Compute time window
    const window = this.computeWindow(dto.startAt, service);

    // 4. Transaction: lock → recheck → insert
    let booking: Booking;
    try {
      booking = await this.prisma.$transaction(async (tx) => {
        // Advisory lock on staff row — prevents TOCTOU under concurrent load
        await tx.$executeRaw`
          SELECT id FROM staff WHERE id = ${dto.staffId}::uuid FOR UPDATE
        `;

        // Recheck overlap inside transaction before INSERT
        const conflicts = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM bookings
          WHERE staff_id   = ${dto.staffId}::uuid
            AND status NOT IN ('CANCELLED', 'NO_SHOW')
            AND tstzrange(start_at, end_at, '[)') && tstzrange(
              ${window.bookingStartAt}::timestamptz,
              ${window.bookingEndAt}::timestamptz,
              '[)'
            )
        `;

        if (conflicts.length > 0) {
          throw new ConflictException('Slot is no longer available');
        }

        return tx.booking.create({
          data: {
            tenantId:        dto.tenantId,
            staffId:         dto.staffId,
            customerId:      dto.customerId,
            locationId:      dto.locationId,
            startAt:         window.bookingStartAt,
            endAt:           window.bookingEndAt,
            serviceStartAt:  window.serviceStartAt,
            serviceEndAt:    window.serviceEndAt,
            totalDurationMin: window.totalDurationMin,
            totalAmount:     service.price,
            currency:        service.currency,
            status:          BookingStatus.PENDING_PAYMENT,
            idempotencyKey:  dto.idempotencyKey,
            notes:           dto.notes,
            services: {
              create: {
                serviceId:  service.id,
                name:       service.name,
                durationMin: service.durationMin,
                price:      service.price,
                currency:   service.currency,
              },
            },
          },
        });
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 10_000,
      });
    } catch (err) {
      // EXCLUDE constraint fired — race condition caught at DB level
      if (err?.code === PG_EXCLUSION_VIOLATION || err?.message?.includes('23P01')) {
        throw new ConflictException('Slot is no longer available');
      }
      throw err;
    }

    // 5. Post-commit: cache idempotency key + invalidate availability cache
    await this.redis.setex(idemKey, 86400, JSON.stringify(booking));
    await this.invalidateAvailabilityFor(dto.tenantId, dto.staffId, window.serviceStartAt);

    // 6. Async side-effects (notification, payment initiation)
    this.events.emit('booking.created', { booking, service });

    return booking;
  }

  // ─── Cancel ───────────────────────────────────────────────────────────────

  async cancelBooking(dto: CancelBookingDto): Promise<Booking> {
    const booking = await this.findOwnedBooking(dto.bookingId, dto.tenantId);

    if (!CANCELLABLE_STATUSES.includes(booking.status)) {
      throw new BadRequestException(
        `Cannot cancel booking with status ${booking.status}`,
      );
    }

    const updated = await this.prisma.booking.update({
      where: { id: dto.bookingId },
      data: {
        status:       BookingStatus.CANCELLED,
        cancelledAt:  new Date(),
        cancelReason: dto.cancelReason,
      },
    });

    await this.invalidateAvailabilityFor(dto.tenantId, booking.staffId, booking.serviceStartAt);
    this.events.emit('booking.cancelled', { booking: updated });

    return updated;
  }

  // ─── Reschedule ───────────────────────────────────────────────────────────

  async rescheduleBooking(dto: RescheduleBookingDto): Promise<Booking> {
    const booking = await this.findOwnedBooking(dto.bookingId, dto.tenantId);

    if (!CANCELLABLE_STATUSES.includes(booking.status)) {
      throw new BadRequestException(`Cannot reschedule booking with status ${booking.status}`);
    }

    // Re-resolve service from the existing booking_services snapshot
    const bookingService = await this.prisma.bookingService.findFirstOrThrow({
      where: { bookingId: booking.id },
    });
    const staffService = await this.prisma.staffService.findUnique({
      where: { staffId_serviceId: { staffId: booking.staffId, serviceId: bookingService.serviceId } },
      include: { service: true },
    });
    if (!staffService) throw new UnprocessableEntityException('Staff-service assignment not found');

    const service = this.resolveServiceDetails(staffService);
    const window  = this.computeWindow(dto.newStartAt, service);

    let updated: Booking;
    try {
      updated = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          SELECT id FROM staff WHERE id = ${booking.staffId}::uuid FOR UPDATE
        `;

        const conflicts = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM bookings
          WHERE staff_id   = ${booking.staffId}::uuid
            AND id         != ${booking.id}::uuid
            AND status NOT IN ('CANCELLED', 'NO_SHOW')
            AND tstzrange(start_at, end_at, '[)') && tstzrange(
              ${window.bookingStartAt}::timestamptz,
              ${window.bookingEndAt}::timestamptz,
              '[)'
            )
        `;

        if (conflicts.length > 0) throw new ConflictException('New slot is not available');

        return tx.booking.update({
          where: { id: booking.id },
          data: {
            startAt:          window.bookingStartAt,
            endAt:            window.bookingEndAt,
            serviceStartAt:   window.serviceStartAt,
            serviceEndAt:     window.serviceEndAt,
            totalDurationMin: window.totalDurationMin,
            status:           BookingStatus.CONFIRMED,
          },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10_000 });
    } catch (err) {
      if (err?.code === PG_EXCLUSION_VIOLATION || err?.message?.includes('23P01')) {
        throw new ConflictException('New slot is not available');
      }
      throw err;
    }

    // Invalidate both old and new date windows
    await Promise.all([
      this.invalidateAvailabilityFor(dto.tenantId, booking.staffId, booking.serviceStartAt),
      this.invalidateAvailabilityFor(dto.tenantId, booking.staffId, window.serviceStartAt),
    ]);
    this.events.emit('booking.rescheduled', { booking: updated, previousStartAt: booking.serviceStartAt });

    return updated;
  }

  // ─── Internal helpers ─────────────────────────────────────────────────────

  private async resolveService(
    tenantId: string,
    staffId: string,
    serviceId: string,
  ): Promise<ResolvedServiceDetails> {
    const staffService = await this.prisma.staffService.findUnique({
      where: { staffId_serviceId: { staffId, serviceId } },
      include: { service: true },
    });

    if (!staffService) {
      // Check whether the service exists at all for a better error message
      const serviceExists = await this.prisma.service.findFirst({
        where: { id: serviceId, tenantId, isActive: true, deletedAt: null },
      });
      if (!serviceExists) throw new NotFoundException('Service not found');
      throw new BadRequestException('Staff is not assigned to this service');
    }

    return this.resolveServiceDetails(staffService);
  }

  private resolveServiceDetails(
    staffService: Awaited<ReturnType<typeof this.prisma.staffService.findUnique>> & { service: any },
  ): ResolvedServiceDetails {
    const { service } = staffService;
    return {
      id:           service.id,
      name:         service.name,
      durationMin:  staffService.durationOverrideMin ?? service.durationMin,
      bufferBefore: staffService.bufferBeforeOverride ?? service.bufferBefore,
      bufferAfter:  staffService.bufferAfterOverride  ?? service.bufferAfter,
      price:        staffService.priceOverride ?? service.price,
      currency:     service.currency,
    };
  }

  private computeWindow(serviceStartAt: Date, service: ResolvedServiceDetails): BookingWindow {
    const serviceEndAt   = addMinutes(serviceStartAt, service.durationMin);
    const bookingStartAt = addMinutes(serviceStartAt, -service.bufferBefore);
    const bookingEndAt   = addMinutes(serviceEndAt,    service.bufferAfter);
    return {
      bookingStartAt,
      bookingEndAt,
      serviceStartAt,
      serviceEndAt,
      totalDurationMin: service.bufferBefore + service.durationMin + service.bufferAfter,
    };
  }

  private async assertCustomerExists(tenantId: string, customerId: string): Promise<void> {
    const exists = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Customer not found');
  }

  async listBookings(params: {
    tenantId: string;
    staffId?: string;
    status?: string;
    from?: Date;
    to?: Date;
    page: number;
    pageSize: number;
  }): Promise<{ items: Booking[]; total: number }> {
    const { tenantId, staffId, status, from, to, page, pageSize } = params;
    const where: Prisma.BookingWhereInput = {
      tenantId,
      ...(staffId ? { staffId } : {}),
      ...(status ? { status: status as BookingStatus } : {}),
      ...(from || to ? { serviceStartAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { serviceStartAt: 'desc' } }),
      this.prisma.booking.count({ where }),
    ]);
    return { items, total };
  }

  async getBooking(bookingId: string, tenantId: string): Promise<Booking> {
    return this.findOwnedBooking(bookingId, tenantId);
  }

  private async findOwnedBooking(bookingId: string, tenantId: string): Promise<Booking> {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, tenantId },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }

  private async invalidateAvailabilityFor(
    tenantId: string,
    staffId: string,
    utcDate: Date,
  ): Promise<void> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { timezone: true },
    });
    await this.availability.invalidate(tenantId, staffId, utcDate, tenant.timezone);
  }
}

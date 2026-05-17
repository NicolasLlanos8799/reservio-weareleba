import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/prisma/prisma.service';
import { RedisService } from '@/shared/redis/redis.service';
import { BookingStatus } from '@prisma/client';
import { addMinutes } from 'date-fns';
import {
  localMinutesToUtc,
  localDayOfWeek,
  effectiveTimezone,
  utcToLocalDate,
} from '@/shared/utils/date.util';

interface Interval { start: Date; end: Date }

export interface SlotResult {
  serviceStartAt: Date;
  serviceEndAt:   Date;
  bookingStartAt: Date;   // buffer-inclusive (stored as bookings.start_at)
  bookingEndAt:   Date;   // buffer-inclusive (stored as bookings.end_at)
}

export interface AvailabilityQuery {
  tenantId:  string;
  staffId:   string;
  serviceId: string;
  date:      string;     // YYYY-MM-DD in the effective local timezone
}

const CACHE_TTL_SECONDS = 60;
const ACTIVE_STATUSES = [BookingStatus.PENDING_PAYMENT, BookingStatus.CONFIRMED];
const SLOT_INTERVAL_MIN = 15;   // granularity for slot generation cursor

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getAvailableSlots(query: AvailabilityQuery): Promise<SlotResult[]> {
    const cacheKey = `avail:${query.tenantId}:${query.staffId}:${query.serviceId}:${query.date}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const slots = await this.computeSlots(query);

    await this.redis.setex(cacheKey, CACHE_TTL_SECONDS, JSON.stringify(slots));
    return slots;
  }

  async invalidate(tenantId: string, staffId: string, utcDate: Date, timezone: string): Promise<void> {
    const date = utcToLocalDate(utcDate, timezone);
    await this.redis.del(`avail:${tenantId}:${staffId}:*:${date}`);
  }

  // ─── Core computation (no cache) ─────────────────────────────────────────

  private async computeSlots(query: AvailabilityQuery): Promise<SlotResult[]> {
    // 1. Load tenant timezone + staff working hours + service details in one round-trip
    const [tenant, staffService, workingHours] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: query.tenantId }, select: { timezone: true } }),
      this.prisma.staffService.findUnique({
        where: { staffId_serviceId: { staffId: query.staffId, serviceId: query.serviceId } },
        include: { service: true },
      }),
      this.prisma.workingHours.findUnique({
        where: {
          staffId_dayOfWeek: {
            staffId: query.staffId,
            dayOfWeek: localDayOfWeek(query.date, tenant?.timezone ?? 'UTC'),
          },
        },
      }),
    ]);

    if (!staffService) return [];
    if (!workingHours?.isActive) return [];

    const tz = effectiveTimezone(tenant.timezone);

    // Resolve buffer/duration: staffService overrides → service defaults
    const bufferBefore = staffService.bufferBeforeOverride ?? staffService.service.bufferBefore;
    const bufferAfter  = staffService.bufferAfterOverride  ?? staffService.service.bufferAfter;
    const duration     = staffService.durationOverrideMin  ?? staffService.service.durationMin;

    // 2. Convert working hours to UTC window
    const windowStart = localMinutesToUtc(query.date, workingHours.openMin, tz);
    const windowEnd   = localMinutesToUtc(query.date, workingHours.closeMin, tz);

    // 3. Load occupied intervals in bulk (bookings + time off) — no N+1
    const occupied = await this.loadOccupied(query.staffId, windowStart, windowEnd);

    // 4. Subtract occupied from working window
    const free = this.subtractIntervals({ start: windowStart, end: windowEnd }, occupied);

    // 5. Generate slots from free intervals
    return this.generateSlots(free, bufferBefore, duration, bufferAfter);
  }

  private async loadOccupied(staffId: string, from: Date, to: Date): Promise<Interval[]> {
    const [bookings, timeOff] = await Promise.all([
      this.prisma.booking.findMany({
        where: {
          staffId,
          status: { in: ACTIVE_STATUSES },
          startAt: { lt: to },
          endAt:   { gt: from },
        },
        select: { startAt: true, endAt: true },
      }),
      this.prisma.staffTimeOff.findMany({
        where: {
          staffId,
          startAt: { lt: to },
          endAt:   { gt: from },
        },
        select: { startAt: true, endAt: true },
      }),
    ]);

    return [
      ...bookings.map(b => ({ start: b.startAt, end: b.endAt })),
      ...timeOff.map(t => ({ start: t.startAt, end: t.endAt })),
    ];
  }

  // ─── Interval algebra ─────────────────────────────────────────────────────

  private subtractIntervals(window: Interval, occupied: Interval[]): Interval[] {
    const sorted = [...occupied].sort((a, b) => a.start.getTime() - b.start.getTime());
    const free: Interval[] = [];
    let cursor = window.start;

    for (const occ of sorted) {
      if (occ.start > cursor) {
        free.push({ start: cursor, end: occ.start < window.end ? occ.start : window.end });
      }
      if (occ.end > cursor) cursor = occ.end;
      if (cursor >= window.end) break;
    }

    if (cursor < window.end) free.push({ start: cursor, end: window.end });
    return free.filter(i => i.end > i.start);
  }

  private generateSlots(
    freeIntervals: Interval[],
    bufferBefore: number,
    duration: number,
    bufferAfter: number,
  ): SlotResult[] {
    const slots: SlotResult[] = [];

    for (const interval of freeIntervals) {
      let cursor = interval.start;

      while (true) {
        const bookingStartAt  = cursor;
        const serviceStartAt  = addMinutes(bookingStartAt, bufferBefore);
        const serviceEndAt    = addMinutes(serviceStartAt, duration);
        const bookingEndAt    = addMinutes(serviceEndAt,   bufferAfter);

        if (bookingEndAt > interval.end) break;

        slots.push({ serviceStartAt, serviceEndAt, bookingStartAt, bookingEndAt });
        cursor = addMinutes(cursor, SLOT_INTERVAL_MIN);
      }
    }

    return slots;
  }
}

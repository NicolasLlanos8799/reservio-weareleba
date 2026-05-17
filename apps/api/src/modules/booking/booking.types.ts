import { z } from 'zod';
import { BookingStatus } from '@prisma/client';

// ─── DTOs ────────────────────────────────────────────────────────────────────

export const CreateBookingSchema = z.object({
  tenantId:       z.string().uuid(),
  staffId:        z.string().uuid(),
  serviceId:      z.string().uuid(),
  customerId:     z.string().uuid(),
  locationId:     z.string().uuid().optional(),
  startAt:        z.coerce.date(),   // UTC — the desired service start time
  idempotencyKey: z.string().min(1).max(64),
  notes:          z.string().max(1000).optional(),
});

export type CreateBookingDto = z.infer<typeof CreateBookingSchema>;

export const RescheduleBookingSchema = z.object({
  bookingId: z.string().uuid(),
  tenantId:  z.string().uuid(),
  newStartAt: z.coerce.date(),   // UTC — new desired service start time
});

export type RescheduleBookingDto = z.infer<typeof RescheduleBookingSchema>;

export const CancelBookingSchema = z.object({
  bookingId:    z.string().uuid(),
  tenantId:     z.string().uuid(),
  cancelReason: z.string().max(500).optional(),
});

export type CancelBookingDto = z.infer<typeof CancelBookingSchema>;

// ─── Domain types ─────────────────────────────────────────────────────────────

export interface ResolvedServiceDetails {
  id: string;
  name: string;
  durationMin: number;
  bufferBefore: number;   // resolved: staffService override ?? service default
  bufferAfter: number;    // resolved: staffService override ?? service default
  price: import('@prisma/client').Prisma.Decimal;
  currency: string;
}

export interface BookingWindow {
  bookingStartAt:  Date;   // buffer-inclusive; stored as bookings.start_at
  bookingEndAt:    Date;   // buffer-inclusive; stored as bookings.end_at
  serviceStartAt:  Date;   // actual service start
  serviceEndAt:    Date;   // actual service end
  totalDurationMin: number;
}

// ─── Error codes ─────────────────────────────────────────────────────────────

export enum BookingErrorCode {
  SLOT_UNAVAILABLE    = 'SLOT_UNAVAILABLE',
  STAFF_NOT_ASSIGNED  = 'STAFF_NOT_ASSIGNED',
  SERVICE_NOT_FOUND   = 'SERVICE_NOT_FOUND',
  CUSTOMER_NOT_FOUND  = 'CUSTOMER_NOT_FOUND',
  INVALID_STATUS      = 'INVALID_STATUS',
  IDEMPOTENCY_MISMATCH = 'IDEMPOTENCY_MISMATCH',
}

export const CANCELLABLE_STATUSES: BookingStatus[] = [
  BookingStatus.PENDING_PAYMENT,
  BookingStatus.CONFIRMED,
];

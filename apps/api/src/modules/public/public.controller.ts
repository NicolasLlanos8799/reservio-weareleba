import {
  Controller, Get, Post, Patch, Param, Body, Query,
  ParseUUIDPipe, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';
import { BookingService } from '@/modules/booking/booking.service';
import { AvailabilityService } from '@/modules/availability/availability.service';
import { PrismaService } from '@/shared/prisma/prisma.service';
import { CreateBookingSchema, CancelBookingSchema } from '@/modules/booking/booking.types';
import { Public, CurrentTenant, ZodPipe } from '@/shared/guards';
import { TenantPayload } from '@/shared/middleware/tenant.middleware';

// ─── Query / body schemas ─────────────────────────────────────────────────────

const AvailabilityQuerySchema = z.object({
  staffId:   z.string().uuid(),
  serviceId: z.string().uuid(),
  date:      z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD'),
});

const PublicCreateSchema    = CreateBookingSchema.omit({ tenantId: true });
const PublicCancelSchema    = CancelBookingSchema.omit({ tenantId: true });

// ─── Public booking API — no auth required; rate-limited ─────────────────────

@Controller('api/v1/public')
@Public()
@UseGuards(ThrottlerGuard)
export class PublicController {
  constructor(
    private readonly bookingService:     BookingService,
    private readonly availabilityService: AvailabilityService,
    private readonly prisma:             PrismaService,
  ) {}

  // GET /api/v1/public/services
  @Get('services')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  listServices(@CurrentTenant() tenant: TenantPayload) {
    return this.prisma.service.findMany({
      where:   { tenantId: tenant.id, isActive: true, deletedAt: null },
      select:  { id: true, name: true, description: true, durationMin: true, price: true, currency: true },
      orderBy: { displayOrder: 'asc' },
    });
  }

  // GET /api/v1/public/staff
  @Get('staff')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  listStaff(@CurrentTenant() tenant: TenantPayload) {
    return this.prisma.staff.findMany({
      where:   { tenantId: tenant.id, isActive: true },
      select:  { id: true, firstName: true, lastName: true, color: true },
      orderBy: { firstName: 'asc' },
    });
  }

  // GET /api/v1/public/availability?staffId=&serviceId=&date=
  @Get('availability')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  getAvailability(
    @CurrentTenant() tenant: TenantPayload,
    @Query(new ZodPipe(AvailabilityQuerySchema)) query: z.infer<typeof AvailabilityQuerySchema>,
  ) {
    return this.availabilityService.getAvailableSlots({
      tenantId:  tenant.id,
      staffId:   query.staffId,
      serviceId: query.serviceId,
      date:      query.date,
    });
  }

  // POST /api/v1/public/bookings
  @Post('bookings')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })   // stricter: abuse surface
  createBooking(
    @CurrentTenant() tenant: TenantPayload,
    @Body(new ZodPipe(PublicCreateSchema)) body: z.infer<typeof PublicCreateSchema>,
  ) {
    return this.bookingService.createBooking({ ...body, tenantId: tenant.id });
  }

  // PATCH /api/v1/public/bookings/:id/cancel
  // Customers cancel their own bookings; service validates ownership via token/email
  @Patch('bookings/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  cancelBooking(
    @CurrentTenant() tenant: TenantPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(PublicCancelSchema)) body: z.infer<typeof PublicCancelSchema>,
  ) {
    return this.bookingService.cancelBooking({
      bookingId:    id,
      tenantId:     tenant.id,
      cancelReason: body.cancelReason,
    });
  }

  // POST /api/v1/webhooks/stripe — signature verified inside service
  // Defined here to keep public routes together; moved to dedicated module later
}

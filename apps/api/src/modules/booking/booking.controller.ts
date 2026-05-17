import {
  Controller, Get, Patch, Param, Body, Query,
  ParseUUIDPipe, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { BookingService } from './booking.service';
import {
  CancelBookingSchema, RescheduleBookingSchema,
} from './booking.types';
import {
  JwtAuthGuard, RolesGuard, Roles,
  CurrentTenant, CurrentUser, ZodPipe,
} from '@/shared/guards';
import { TenantPayload, AuthenticatedUser } from '@/shared/middleware/tenant.middleware';
import { z } from 'zod';

const ListBookingsQuerySchema = z.object({
  staffId:   z.string().uuid().optional(),
  status:    z.string().optional(),
  from:      z.coerce.date().optional(),
  to:        z.coerce.date().optional(),
  page:      z.coerce.number().int().min(1).default(1),
  pageSize:  z.coerce.number().int().min(1).max(100).default(20),
});

const CancelBodySchema    = CancelBookingSchema.omit({ bookingId: true, tenantId: true });
const RescheduleBodySchema = RescheduleBookingSchema.omit({ bookingId: true, tenantId: true });

// ─── Private management API (authenticated staff/owners) ─────────────────────

@Controller('api/v1/bookings')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Get()
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTIONIST)
  list(
    @CurrentTenant() tenant: TenantPayload,
    @Query(new ZodPipe(ListBookingsQuerySchema)) query: z.infer<typeof ListBookingsQuerySchema>,
  ) {
    return this.bookingService.listBookings({ tenantId: tenant.id, ...query });
  }

  @Get(':id')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.STAFF)
  get(
    @CurrentTenant() tenant: TenantPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bookingService.getBooking(id, tenant.id);
  }

  @Patch(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTIONIST)
  cancel(
    @CurrentTenant() tenant: TenantPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(CancelBodySchema)) body: z.infer<typeof CancelBodySchema>,
  ) {
    return this.bookingService.cancelBooking({
      bookingId: id,
      tenantId:  tenant.id,
      cancelReason: body.cancelReason,
    });
  }

  @Patch(':id/reschedule')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTIONIST)
  reschedule(
    @CurrentTenant() tenant: TenantPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(RescheduleBodySchema)) body: z.infer<typeof RescheduleBodySchema>,
  ) {
    return this.bookingService.rescheduleBooking({
      bookingId:  id,
      tenantId:   tenant.id,
      newStartAt: body.newStartAt,
    });
  }
}

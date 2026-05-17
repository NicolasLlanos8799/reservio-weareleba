import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ServiceService } from '../service/service.service';
import { StaffService } from '../staff/staff.service';
import { AvailabilityService } from '../availability/availability.service';

@Controller({ path: 'widget', version: '1' })
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 60, ttl: 60_000 } })
export class WidgetController {
  constructor(
    private readonly services: ServiceService,
    private readonly staff: StaffService,
    private readonly availability: AvailabilityService,
  ) {}

  @Get(':tenantId/services')
  getServices(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.services.findAllByTenant(tenantId);
  }

  @Get(':tenantId/staff')
  getStaff(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.staff.findAllByTenant(tenantId);
  }

  @Get(':tenantId/availability')
  getAvailability(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Query('serviceId') serviceId: string,
    @Query('staffId') staffId: string,
    @Query('date') date: string,
  ) {
    return this.availability.getAvailableSlots({ tenantId, serviceId, staffId, date });
  }
}

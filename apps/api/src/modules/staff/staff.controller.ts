import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { StaffService } from './staff.service';
import { JwtAuthGuard, CurrentTenant } from '@/shared/guards';
import { TenantPayload } from '@/shared/middleware/tenant.middleware';

@Controller({ path: 'staff', version: '1' })
@UseGuards(JwtAuthGuard)
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  findAll(@CurrentTenant() tenant: TenantPayload) {
    return this.staff.findAllByTenant(tenant.id);
  }

  @Get(':id')
  findOne(
    @CurrentTenant() tenant: TenantPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.staff.findById(tenant.id, id);
  }
}

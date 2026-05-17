import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ServiceService } from './service.service';
import { JwtAuthGuard, CurrentTenant } from '@/shared/guards';
import { TenantPayload } from '@/shared/middleware/tenant.middleware';

@Controller({ path: 'services', version: '1' })
@UseGuards(JwtAuthGuard)
export class ServiceController {
  constructor(private readonly services: ServiceService) {}

  @Get()
  findAll(@CurrentTenant() tenant: TenantPayload) {
    return this.services.findAllByTenant(tenant.id);
  }

  @Get(':id')
  findOne(
    @CurrentTenant() tenant: TenantPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.services.findById(tenant.id, id);
  }
}

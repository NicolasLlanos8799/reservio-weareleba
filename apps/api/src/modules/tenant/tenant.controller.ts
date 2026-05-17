import { Controller, Get, UseGuards } from '@nestjs/common';
import { TenantService } from './tenant.service';
import { JwtAuthGuard, CurrentTenant } from '@/shared/guards';
import { TenantPayload } from '@/shared/middleware/tenant.middleware';

@Controller({ path: 'tenant', version: '1' })
@UseGuards(JwtAuthGuard)
export class TenantController {
  constructor(private readonly tenants: TenantService) {}

  @Get()
  getCurrent(@CurrentTenant() tenant: TenantPayload) {
    return this.tenants.findById(tenant.id);
  }
}

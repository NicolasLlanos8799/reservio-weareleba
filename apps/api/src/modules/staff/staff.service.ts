import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/prisma/prisma.service';

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllByTenant(tenantId: string) {
    return this.prisma.staff.findMany({
      where: { tenantId, isActive: true },
      include: { services: { include: { service: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findById(tenantId: string, staffId: string) {
    return this.prisma.staff.findFirstOrThrow({
      where: { id: staffId, tenantId },
      include: { services: { include: { service: true } } },
    });
  }
}

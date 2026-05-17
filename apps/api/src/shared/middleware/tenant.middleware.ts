import {
  Injectable, NestMiddleware,
  NotFoundException, BadRequestException,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '@/shared/prisma/prisma.service';
import { RedisService } from '@/shared/redis/redis.service';

export interface TenantPayload {
  id:       string;
  slug:     string;
  timezone: string;
  plan:     string;
}

export interface AuthenticatedUser {
  id:       string;
  tenantId: string;
  role:     string;
}

export interface TenantRequest extends Request {
  tenant:      TenantPayload;
  user?:       AuthenticatedUser;
  correlationId: string;
}

const TENANT_CACHE_TTL = 300; // 5 min
const BASE_DOMAIN = process.env.BASE_DOMAIN ?? 'app.com';

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async use(req: TenantRequest, _res: Response, next: NextFunction): Promise<void> {
    req.correlationId = crypto.randomUUID();

    const slug = this.resolveSlug(req);
    if (!slug) throw new BadRequestException('Tenant could not be resolved from request');

    const cacheKey = `tenant:slug:${slug}`;
    const cached   = await this.redis.get(cacheKey);

    if (cached) {
      req.tenant = JSON.parse(cached);
      return next();
    }

    const tenant = await this.prisma.tenant.findFirst({
      where:  { slug, deletedAt: null },
      select: { id: true, slug: true, timezone: true, plan: true },
    });

    if (!tenant) throw new NotFoundException(`Tenant '${slug}' not found`);

    await this.redis.setex(cacheKey, TENANT_CACHE_TTL, JSON.stringify(tenant));
    req.tenant = tenant;
    next();
  }

  private resolveSlug(req: Request): string | null {
    // 1. Explicit header — internal clients, SDKs, mobile apps
    const header = req.headers['x-tenant-slug'];
    if (typeof header === 'string' && header.length) return header;

    // 2. Subdomain: {slug}.app.com
    const host  = (req.headers.host ?? '').split(':')[0];
    const parts = host.split('.');
    const baseParts = BASE_DOMAIN.split('.').length;
    if (parts.length > baseParts) return parts[0];

    return null;
  }
}

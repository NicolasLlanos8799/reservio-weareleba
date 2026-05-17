import {
  Injectable, CanActivate, ExecutionContext,
  UnauthorizedException, ForbiddenException,
  SetMetadata, createParamDecorator, PipeTransform,
  ArgumentMetadata, BadRequestException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { ZodSchema, ZodError } from 'zod';
import { TenantRequest, TenantPayload, AuthenticatedUser } from '@/shared/middleware/tenant.middleware';

// ─── Metadata symbols ─────────────────────────────────────────────────────────

export const IS_PUBLIC      = Symbol('IS_PUBLIC');
export const REQUIRED_ROLES = Symbol('REQUIRED_ROLES');

// ─── Decorators ───────────────────────────────────────────────────────────────

export const Public = ()                    => SetMetadata(IS_PUBLIC, true);
export const Roles  = (...r: UserRole[])    => SetMetadata(REQUIRED_ROLES, r);

export const CurrentTenant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): TenantPayload =>
    ctx.switchToHttp().getRequest<TenantRequest>().tenant,
);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthenticatedUser =>
    ctx.switchToHttp().getRequest<TenantRequest>().user!,
);

export const CorrelationId = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): string =>
    ctx.switchToHttp().getRequest<TenantRequest>().correlationId,
);

// ─── JWT payload ──────────────────────────────────────────────────────────────

export interface JwtPayload {
  sub:      string;
  tenantId: string;
  role:     UserRole;
  iat:      number;
  exp:      number;
}

// ─── Auth guard ───────────────────────────────────────────────────────────────

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      ctx.getHandler(), ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req   = ctx.switchToHttp().getRequest<TenantRequest>();
    const token = this.extractBearer(req);
    if (!token) throw new UnauthorizedException('Missing authentication token');

    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (payload.tenantId !== req.tenant.id) {
      throw new ForbiddenException('Token tenant mismatch');
    }

    req.user = { id: payload.sub, tenantId: payload.tenantId, role: payload.role };
    return true;
  }

  private extractBearer(req: TenantRequest): string | null {
    const auth = req.headers.authorization;
    return auth?.startsWith('Bearer ') ? auth.slice(7) : null;
  }
}

// ─── Roles guard ──────────────────────────────────────────────────────────────

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[]>(REQUIRED_ROLES, [
      ctx.getHandler(), ctx.getClass(),
    ]);
    if (!required?.length) return true;

    const req = ctx.switchToHttp().getRequest<TenantRequest>();
    if (!req.user) throw new UnauthorizedException();
    if (!required.includes(req.user.role as UserRole)) {
      throw new ForbiddenException(`Requires one of: ${required.join(', ')}`);
    }
    return true;
  }
}

// ─── Zod validation pipe ──────────────────────────────────────────────────────

export class ZodPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown, _meta: ArgumentMetadata): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const errors = (result.error as ZodError).flatten().fieldErrors;
      throw new BadRequestException({ message: 'Validation failed', errors });
    }
    return result.data;
  }
}

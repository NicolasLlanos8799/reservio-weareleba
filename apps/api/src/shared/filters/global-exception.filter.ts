import {
  ExceptionFilter, Catch, ArgumentsHost, HttpException,
  HttpStatus, Injectable, NestInterceptor,
  ExecutionContext, CallHandler, Logger,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { TenantRequest } from '@/shared/middleware/tenant.middleware';

// ─── Standardized error envelope ─────────────────────────────────────────────

interface ApiError {
  statusCode:    number;
  error:         string;
  message:       string;
  correlationId: string;
  details?:      unknown;
}

// ─── Prisma error → HTTP status map ──────────────────────────────────────────

const PRISMA_HTTP_MAP: Record<string, number> = {
  P2002: HttpStatus.CONFLICT,          // unique constraint
  P2025: HttpStatus.NOT_FOUND,         // record not found
  P2003: HttpStatus.UNPROCESSABLE_ENTITY, // foreign key violation
};

const PG_HTTP_MAP: Record<string, number> = {
  '23P01': HttpStatus.CONFLICT,        // exclusion constraint (double-booking)
  '23505': HttpStatus.CONFLICT,        // unique violation
  '23503': HttpStatus.UNPROCESSABLE_ENTITY, // FK violation
};

// ─── Global exception filter ──────────────────────────────────────────────────

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx  = host.switchToHttp();
    const req  = ctx.getRequest<TenantRequest>();
    const res  = ctx.getResponse<Response>();
    const cid  = req.correlationId ?? 'unknown';

    const { statusCode, message, details } = this.classify(exception);

    if (statusCode >= 500) {
      this.logger.error({ correlationId: cid, exception });
    }

    const body: ApiError = {
      statusCode,
      error:   HttpStatus[statusCode] ?? 'INTERNAL_SERVER_ERROR',
      message,
      correlationId: cid,
      ...(details ? { details } : {}),
    };

    res.status(statusCode).json(body);
  }

  private classify(ex: unknown): { statusCode: number; message: string; details?: unknown } {
    // NestJS HTTP exceptions
    if (ex instanceof HttpException) {
      const res = ex.getResponse();
      const message = typeof res === 'object' && 'message' in (res as object)
        ? String((res as any).message)
        : ex.message;
      const details = typeof res === 'object' && 'errors' in (res as object)
        ? (res as any).errors
        : undefined;
      return { statusCode: ex.getStatus(), message, details };
    }

    // Prisma client errors
    if (ex instanceof Prisma.PrismaClientKnownRequestError) {
      const statusCode = PRISMA_HTTP_MAP[ex.code] ?? HttpStatus.INTERNAL_SERVER_ERROR;
      return { statusCode, message: this.prismaMessage(ex) };
    }

    // Raw PostgreSQL errors bubbled via Prisma raw queries
    if (ex instanceof Prisma.PrismaClientUnknownRequestError) {
      const pgCode = (ex as any)?.cause?.code as string | undefined;
      const statusCode = pgCode ? (PG_HTTP_MAP[pgCode] ?? 500) : 500;
      const message = statusCode === HttpStatus.CONFLICT
        ? 'Slot is no longer available'
        : 'Database error';
      return { statusCode, message };
    }

    // Zod (should be caught by ZodPipe, but as fallback)
    if (ex instanceof ZodError) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message:    'Validation failed',
        details:    ex.flatten().fieldErrors,
      };
    }

    return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal server error' };
  }

  private prismaMessage(ex: Prisma.PrismaClientKnownRequestError): string {
    switch (ex.code) {
      case 'P2002': return 'A record with these values already exists';
      case 'P2025': return 'Record not found';
      case 'P2003': return 'Related record does not exist';
      default:      return 'Database operation failed';
    }
  }
}

// ─── Correlation ID + request logging interceptor ─────────────────────────────

@Injectable()
export class RequestLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req  = ctx.switchToHttp().getRequest<TenantRequest>();
    const start = Date.now();

    return next.handle().pipe(
      tap(() => {
        const res = ctx.switchToHttp().getResponse<Response>();
        this.logger.log(
          `${req.method} ${req.url} ${res.statusCode} +${Date.now() - start}ms cid=${req.correlationId}`,
        );
        res.setHeader('X-Correlation-Id', req.correlationId);
      }),
    );
  }
}

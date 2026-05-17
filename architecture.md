# System Architecture — Salon Booking SaaS

## 1. High-Level Architecture

```
Client (Next.js 15)
      │
      ▼
API Gateway (NestJS — modular monolith)
      │
      ├── Booking Engine          ← core scheduling logic
      ├── Availability Engine     ← dynamic slot computation
      ├── Tenant Resolver         ← isolation middleware
      ├── Queue Layer (BullMQ)    ← async side-effects
      │
      ├── PostgreSQL (primary)    ← transactional source of truth
      ├── Redis                   ← availability cache + queue backend
      └── Stripe / Resend         ← external services
```

Architecture style: **modular monolith**, seams designed for future microservice extraction.

---

## 2. Multi-Tenant Strategy

- **Isolation model**: shared database, shared schema, `tenant_id` on every row.
- **Enforcement**: global NestJS guard injects `tenantId` into every request context. Prisma middleware appends `WHERE tenant_id = ?` automatically.
- **Row-level security**: PostgreSQL RLS enabled as secondary enforcement layer.
- **Tenant resolution**: subdomain → `tenants.slug` lookup, result cached in Redis (5 min TTL).
- **Data boundaries**: no cross-tenant joins possible at query layer.

```
tenants
  id          UUID PK
  slug        VARCHAR UNIQUE       ← subdomain key
  name        VARCHAR
  plan        ENUM(starter, pro, enterprise)
  timezone    VARCHAR              ← business local TZ (display only; all storage UTC)
  settings    JSONB
  created_at  TIMESTAMPTZ
```

---

## 3. Database Architecture

### Schema overview

```
tenants
users                 (tenant_id FK)
staff                 (tenant_id FK)
services              (tenant_id FK)
staff_services        (staff_id, service_id — junction)
locations             (tenant_id FK — multi-location support)
working_hours         (staff_id, day_of_week, open_time, close_time)
time_off              (staff_id, start_at TIMESTAMPTZ, end_at TIMESTAMPTZ)
bookings              (tenant_id, staff_id, customer_id, start_at, end_at — UTC)
booking_services      (booking_id, service_id, duration_min, price)
buffer_rules          (staff_id or service_id, before_min, after_min)
customers             (tenant_id FK)
payments              (booking_id, stripe_payment_intent_id, status, amount)
```

### Key constraints

```sql
-- Prevents double-booking at DB level
CREATE UNIQUE INDEX bookings_staff_slot_unique
  ON bookings (staff_id, start_at)
  WHERE status NOT IN ('cancelled', 'no_show');

-- Exclusion constraint for overlap detection
CREATE EXTENSION btree_gist;
ALTER TABLE bookings ADD CONSTRAINT no_overlap
  EXCLUDE USING gist (
    staff_id WITH =,
    tstzrange(start_at, end_at) WITH &&
  )
  WHERE (status NOT IN ('cancelled', 'no_show'));
```

### Indexing strategy

```sql
CREATE INDEX ON bookings (tenant_id, staff_id, start_at);
CREATE INDEX ON bookings (tenant_id, customer_id);
CREATE INDEX ON working_hours (staff_id, day_of_week);
CREATE INDEX ON time_off (staff_id, start_at, end_at);
CREATE INDEX ON time_off USING gist (staff_id, tstzrange(start_at, end_at));
```

---

## 4. Module Boundaries

```
apps/
  api/                          ← NestJS application
    src/
      main.ts
      app.module.ts

      modules/
        tenant/                 ← tenant resolution, context injection
        auth/                   ← JWT, session, RBAC
        booking/                ← booking engine (core)
        availability/           ← slot computation engine
        schedule/               ← working hours, time-off management
        staff/                  ← staff CRUD, staff-service assignments
        service/                ← service catalog, duration, pricing
        customer/               ← customer profiles
        payment/                ← Stripe payment lifecycle
        notification/           ← email/SMS via Resend
        queue/                  ← BullMQ producers/consumers
        location/               ← multi-location support

      shared/
        prisma/                 ← PrismaService, tenant middleware
        redis/                  ← RedisService
        guards/                 ← TenantGuard, AuthGuard, RolesGuard
        decorators/             ← @Tenant(), @CurrentUser()
        interceptors/           ← TenantInjector, LoggingInterceptor
        types/                  ← global TypeScript types
        utils/                  ← date utils (UTC enforcement)

  web/                          ← Next.js 15 frontend
```

---

## 5. Booking Engine Architecture

### Invariants
- Every booking is atomic inside a single PostgreSQL transaction.
- Availability is re-checked inside the transaction before INSERT.
- Idempotency key required on booking creation (client-generated UUID).

### Booking creation flow

```
POST /bookings
  │
  ├─ 1. Validate request (service exists, staff assigned to service)
  ├─ 2. BEGIN TRANSACTION
  │     ├─ SELECT staff row FOR UPDATE  (advisory lock on staff_id)
  │     ├─ Recompute availability window (UTC) inside transaction
  │     ├─ Check no overlap via tstzrange exclusion constraint
  │     ├─ INSERT booking (status = pending_payment | confirmed)
  │     ├─ INSERT booking_services
  │     └─ COMMIT
  ├─ 3. Enqueue: payment.initiate | notification.send
  └─ 4. Invalidate availability cache (Redis)
```

### Concurrency safety
- PostgreSQL `EXCLUDE USING gist` constraint is the last-line guard.
- `SELECT FOR UPDATE` on staff row prevents TOCTOU race during high concurrency.
- Idempotency key stored in Redis with 24h TTL — duplicate requests return existing booking.

### Booking states

```
pending_payment → confirmed → completed
                → cancelled
                → no_show
```

---

## 6. Availability Engine Architecture

### Design principle
Slots are **never pre-generated**. Availability is computed on-demand from:
1. Staff working hours (weekly schedule)
2. Existing bookings (including buffer times)
3. Time off entries
4. Service duration + buffer rules

### Computation algorithm

```
computeAvailableSlots(staffId, serviceId, date, tenantId):

  1. Load working_hours for staff on date.dayOfWeek → [open, close] UTC
  2. Load buffer_rules for (staff_id, service_id)
  3. Load all bookings for staff on date (status = confirmed | pending_payment)
     → expand each: [booking.start_at - buffer_before, booking.end_at + buffer_after]
  4. Load time_off overlapping date range
  5. Build occupied intervals = bookings_expanded ∪ time_off
  6. Free intervals = working_window \ occupied_intervals
  7. Chop free intervals into slots of size = service.duration_min
     → each slot must fit: slot.end + buffer_after ≤ working_window.close
  8. Return slots (UTC); frontend converts to tenant timezone for display
```

### Cache strategy
- Key: `avail:{tenantId}:{staffId}:{serviceId}:{date}` (date = UTC date string)
- TTL: 60 seconds
- Invalidation: on any booking mutation or schedule change for that staff

---

## 7. API Structure

```
/api/v1/

  # Availability (public-facing, tenant-scoped)
  GET    /availability            ?staffId, serviceId, from, to

  # Bookings
  POST   /bookings                body: { staffId, serviceId, customerId, startAt, idempotencyKey }
  GET    /bookings/:id
  PATCH  /bookings/:id/cancel
  PATCH  /bookings/:id/reschedule

  # Staff management
  GET    /staff
  GET    /staff/:id/schedule
  PUT    /staff/:id/working-hours
  POST   /staff/:id/time-off

  # Services
  GET    /services
  POST   /services
  PATCH  /services/:id

  # Customers
  GET    /customers
  POST   /customers

  # Webhooks (public, signature-verified)
  POST   /webhooks/stripe
```

All timestamps in request/response: **ISO 8601 UTC**.

---

## 8. Queue / Background Job Strategy

Backend: **BullMQ + Redis**

```
Queues:

  booking.notifications
    → send confirmation email (Resend)
    → send SMS reminder (T-24h, T-1h)

  booking.reminders
    → scheduled job: scan upcoming bookings, enqueue SMS/email
    → cron: every 15 min

  payment.processing
    → initiate Stripe PaymentIntent
    → handle webhook → confirm or cancel booking

  booking.cleanup
    → cron: every 5 min
    → expire pending_payment bookings older than 15 min (release slot)

  reports.generate
    → tenant-level revenue/booking reports (async, on-demand)
```

Workers run in the same NestJS process initially; extractable to separate containers later.

---

## 9. Deployment Architecture

```
Production:

  ┌──────────────────────────────────────┐
  │  Vercel  (Next.js frontend)          │
  └──────────────┬───────────────────────┘
                 │ HTTPS
  ┌──────────────▼───────────────────────┐
  │  Railway / Render  (NestJS API)      │
  │  - horizontally scalable containers  │
  │  - BullMQ workers (same or separate) │
  └───────┬──────────────┬───────────────┘
          │              │
  ┌───────▼──────┐  ┌────▼──────────┐
  │  PostgreSQL  │  │  Redis        │
  │  Neon/Supabase│  │  Upstash      │
  └──────────────┘  └───────────────┘
```

- Secrets: environment variables only, never in code.
- Migrations: Prisma Migrate, run in CI pipeline before deploy.
- Zero-downtime deploys: rolling restarts, no long-running schema locks.

---

## 10. Scalability Strategy

| Concern | Strategy |
|---|---|
| High booking concurrency | PostgreSQL exclusion constraints + row-level locks |
| Availability read load | Redis cache (60s TTL), short-circuit before DB hit |
| Multi-tenant query isolation | `tenant_id` composite indexes on all hot tables |
| Worker scaling | BullMQ workers scale horizontally independently |
| DB connection pressure | PgBouncer connection pooling in front of Postgres |
| Future service extraction | Module boundaries already drawn; booking + availability extracted first |
| Read scaling | PostgreSQL read replicas for availability queries |

---

## 11. Critical Technical Rules

1. All columns storing time use `TIMESTAMPTZ` (UTC). No `TIMESTAMP WITHOUT TIME ZONE` anywhere.
2. `tenants.timezone` exists for display conversion only — never used in DB queries.
3. Every booking write wrapped in explicit `BEGIN / COMMIT` transaction.
4. `SELECT FOR UPDATE` on staff row before availability recheck inside transaction.
5. No pre-generated slot tables. Slots computed from working hours delta minus bookings.
6. Idempotency keys on all booking creation endpoints (Redis-backed, 24h window).
7. Buffer times applied to both ends of a booking before free-interval computation.
8. PostgreSQL RLS as defense-in-depth, beyond application-layer tenant filtering.

-- ============================================================
-- Raw PostgreSQL constraints not expressible in Prisma schema.
-- Run AFTER prisma migrate deploy via a custom migration step.
-- ============================================================

-- ─── Extensions (idempotent) ──────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ─── Booking overlap prevention ───────────────────────────
-- Prevents any two active bookings for the same staff from overlapping.
-- start_at/end_at are buffer-inclusive, so buffers are implicitly enforced.
ALTER TABLE bookings
  ADD CONSTRAINT bookings_no_overlap
  EXCLUDE USING gist (
    staff_id  WITH =,
    tstzrange(start_at, end_at, '[)') WITH &&
  )
  WHERE (status NOT IN ('CANCELLED', 'NO_SHOW'));

-- ─── Staff time-off overlap prevention ────────────────────
-- Prevents overlapping time-off entries for the same staff member.
ALTER TABLE staff_time_off
  ADD CONSTRAINT staff_time_off_no_overlap
  EXCLUDE USING gist (
    staff_id WITH =,
    tstzrange(start_at, end_at, '[)') WITH &&
  );

-- ─── Working hours sanity check ───────────────────────────
ALTER TABLE working_hours
  ADD CONSTRAINT working_hours_valid_range
  CHECK (close_min > open_min AND open_min >= 0 AND close_min <= 1439);

-- ─── Booking time ordering ────────────────────────────────
ALTER TABLE bookings
  ADD CONSTRAINT bookings_time_order
  CHECK (end_at > start_at AND service_end_at > service_start_at);

ALTER TABLE staff_time_off
  ADD CONSTRAINT staff_time_off_time_order
  CHECK (end_at > start_at);

-- ─── Partial indexes ──────────────────────────────────────
-- Active bookings per staff — used by availability engine
CREATE INDEX bookings_active_staff_idx
  ON bookings (staff_id, start_at, end_at)
  WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED');

-- Active bookings per tenant — used by dashboard queries
CREATE INDEX bookings_active_tenant_idx
  ON bookings (tenant_id, start_at)
  WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED');

-- Pending notifications — used by notification worker
CREATE INDEX notifications_pending_idx
  ON notifications (created_at)
  WHERE status = 'PENDING';

-- Expired idempotency keys — used by cleanup job
CREATE INDEX idempotency_keys_expired_idx
  ON idempotency_keys (expires_at)
  WHERE expires_at < NOW();

-- Active services per tenant — used by catalog queries
CREATE INDEX services_active_tenant_idx
  ON services (tenant_id, display_order)
  WHERE is_active = true AND deleted_at IS NULL;

-- Active staff per tenant — used by scheduling queries
CREATE INDEX staff_active_tenant_idx
  ON staff (tenant_id)
  WHERE is_active = true;

-- ─── Row-Level Security (defense-in-depth) ────────────────
-- Application layer (Prisma middleware) is the primary enforcement.
-- RLS is a secondary guardrail to prevent raw SQL cross-tenant leaks.

ALTER TABLE users      ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff      ENABLE ROW LEVEL SECURITY;
ALTER TABLE services   ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers  ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings   ENABLE ROW LEVEL SECURITY;
ALTER TABLE locations  ENABLE ROW LEVEL SECURITY;

-- Policy: app role sees only its own tenant (set via SET app.current_tenant_id)
CREATE POLICY tenant_isolation ON users
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE POLICY tenant_isolation ON staff
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE POLICY tenant_isolation ON services
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE POLICY tenant_isolation ON customers
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE POLICY tenant_isolation ON bookings
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE POLICY tenant_isolation ON locations
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- ─── Soft-delete patterns ─────────────────────────────────
-- Soft-delete justified on: tenants, users, services, customers
-- Hard-delete used for: working_hours, staff_time_off, staff_services
--   (these are operational records with no audit or regulatory need)

-- Soft-delete index for common filtered queries
CREATE INDEX tenants_active_idx  ON tenants  (slug)  WHERE deleted_at IS NULL;
CREATE INDEX users_active_idx    ON users    (tenant_id, email) WHERE deleted_at IS NULL;
CREATE INDEX services_soft_idx   ON services (tenant_id) WHERE deleted_at IS NULL;
CREATE INDEX customers_soft_idx  ON customers (tenant_id) WHERE deleted_at IS NULL;

-- ─── Migration order (reference) ──────────────────────────
-- 1. tenants
-- 2. users
-- 3. locations
-- 4. staff
-- 5. services
-- 6. staff_services
-- 7. working_hours
-- 8. staff_time_off
-- 9. customers
-- 10. bookings
-- 11. booking_services
-- 12. payments
-- 13. notifications
-- 14. idempotency_keys
-- 15. [this file] constraints.sql

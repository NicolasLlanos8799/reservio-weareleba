// ─── API Error ────────────────────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    public readonly status:        number,
    message:                       string,
    public readonly code?:         string,
    public readonly correlationId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isConflict()      { return this.status === 409; }
  get isUnauthorized()  { return this.status === 401; }
  get isForbidden()     { return this.status === 403; }
  get isNotFound()      { return this.status === 404; }
  get isValidation()    { return this.status === 400; }
}

// ─── API Client ───────────────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL!;

interface RequestOptions extends Omit<RequestInit, 'body'> {
  params?: Record<string, string | undefined>;
  body?:   unknown;
}

class ApiClient {
  private slug:  string | null = null;
  private token: string | null = null;

  setTenant(slug: string)   { this.slug  = slug;  }
  setToken(token: string)   { this.token = token; }
  clearToken()               { this.token = null;  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.slug)  h['X-Tenant-Slug']  = this.slug;
    if (this.token) h['Authorization']  = `Bearer ${this.token}`;
    return h;
  }

  async request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const { params, body, ...init } = opts;

    const url = new URL(`${API_BASE}${path}`);
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined) url.searchParams.set(k, v);
      });
    }

    const res = await fetch(url.toString(), {
      ...init,
      headers: this.headers(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      // Next.js 15: opt out of default caching for mutable data
      cache: init.method && init.method !== 'GET' ? 'no-store' : 'no-store',
    });

    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      throw new ApiError(
        res.status,
        payload.message ?? 'Request failed',
        payload.code,
        payload.correlationId,
      );
    }

    if (res.status === 204) return undefined as T;
    return res.json();
  }

  get<T>(path: string, params?: RequestOptions['params'])  {
    return this.request<T>(path, { method: 'GET', params });
  }
  post<T>(path: string, body: unknown)  {
    return this.request<T>(path, { method: 'POST', body });
  }
  patch<T>(path: string, body: unknown) {
    return this.request<T>(path, { method: 'PATCH', body });
  }
  delete<T>(path: string) {
    return this.request<T>(path, { method: 'DELETE' });
  }
}

export const api = new ApiClient();

// ─── Typed API surface ────────────────────────────────────────────────────────
// Single import point for all API calls — keeps hooks clean.

export const publicApi = {
  services:     (tenantSlug: string) =>
    new ApiClient().setTenant(tenantSlug) && api.get<Service[]>('/api/v1/public/services'),
  staff:        () => api.get<StaffMember[]>('/api/v1/public/staff'),
  availability: (p: AvailabilityParams) =>
    api.get<SlotResult[]>('/api/v1/public/availability', {
      staffId: p.staffId, serviceId: p.serviceId, date: p.date,
    }),
  createBooking: (body: CreateBookingBody) =>
    api.post<Booking>('/api/v1/public/bookings', body),
  cancelBooking:  (id: string, body: { cancelReason?: string }) =>
    api.patch<Booking>(`/api/v1/public/bookings/${id}/cancel`, body),
};

export const privateApi = {
  bookings: {
    list:       (p?: ListBookingsParams) => api.get<PaginatedBookings>('/api/v1/bookings', p),
    get:        (id: string)             => api.get<Booking>(`/api/v1/bookings/${id}`),
    cancel:     (id: string, body: { cancelReason?: string }) =>
      api.patch<Booking>(`/api/v1/bookings/${id}/cancel`, body),
    reschedule: (id: string, body: { newStartAt: string }) =>
      api.patch<Booking>(`/api/v1/bookings/${id}/reschedule`, body),
  },
};

// ─── Shared API types ─────────────────────────────────────────────────────────

export interface Service      { id: string; name: string; description?: string; durationMin: number; price: string; currency: string }
export interface StaffMember  { id: string; firstName: string; lastName: string; color?: string }
export interface SlotResult   { serviceStartAt: string; serviceEndAt: string; bookingStartAt: string; bookingEndAt: string }
export interface Booking      { id: string; status: string; startAt: string; endAt: string; serviceStartAt: string; totalAmount: string; currency: string }
export interface AvailabilityParams  { staffId: string; serviceId: string; date: string }
export interface CreateBookingBody   { staffId: string; serviceId: string; customerId: string; startAt: string; idempotencyKey: string; notes?: string }
export interface ListBookingsParams  { staffId?: string; status?: string; from?: string; to?: string; page?: string; pageSize?: string }
export interface PaginatedBookings   { data: Booking[]; total: number; page: number; pageSize: number }

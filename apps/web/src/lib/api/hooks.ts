'use client';
import {
  useQuery, useMutation, useQueryClient,
  UseQueryOptions,
} from '@tanstack/react-query';
import { publicApi, privateApi, ApiError, Booking, SlotResult } from './client';

// ─── Query key factory — single source of truth for cache invalidation ────────

export const qk = {
  services:     (tenantId: string)                                     => ['services',     tenantId]                        as const,
  staff:        (tenantId: string)                                     => ['staff',         tenantId]                        as const,
  availability: (tenantId: string, staffId: string, serviceId: string, date: string) =>
                                                                          ['availability', tenantId, staffId, serviceId, date] as const,
  bookings:     (tenantId: string, filters?: object)                   => ['bookings',     tenantId, filters]                as const,
  booking:      (id: string)                                           => ['booking',       id]                              as const,
} as const;

// ─── Public hooks (booking widget) ────────────────────────────────────────────

export function useServices(tenantId: string) {
  return useQuery({
    queryKey:  qk.services(tenantId),
    queryFn:   () => publicApi.services(tenantId),
    staleTime: 5 * 60_000,   // services change rarely
  });
}

export function useStaff(tenantId: string) {
  return useQuery({
    queryKey:  qk.staff(tenantId),
    queryFn:   () => publicApi.staff(),
    staleTime: 5 * 60_000,
  });
}

export function useAvailability(
  params: { tenantId: string; staffId: string; serviceId: string; date: string },
  opts?: Partial<UseQueryOptions<SlotResult[]>>,
) {
  const { tenantId, ...rest } = params;
  return useQuery({
    queryKey:  qk.availability(tenantId, rest.staffId, rest.serviceId, rest.date),
    queryFn:   () => publicApi.availability(rest),
    staleTime: 30_000,    // 30s — slightly under server cache TTL (60s)
    refetchOnWindowFocus: true,   // re-validate when user returns to tab
    enabled: !!rest.staffId && !!rest.serviceId && !!rest.date,
    ...opts,
  });
}

export function useCreateBooking(tenantId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: publicApi.createBooking,
    onSuccess:  (booking) => {
      // Invalidate ALL availability for this tenant — staff slot is now taken
      qc.invalidateQueries({ queryKey: ['availability', tenantId] });
      qc.setQueryData(qk.booking(booking.id), booking);
    },
  });
}

export function useCancelPublicBooking(tenantId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, cancelReason }: { id: string; cancelReason?: string }) =>
      publicApi.cancelBooking(id, { cancelReason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['availability', tenantId] });
      qc.invalidateQueries({ queryKey: ['bookings',     tenantId] });
    },
  });
}

// ─── Private hooks (dashboard) ────────────────────────────────────────────────

export function useBookings(tenantId: string, filters?: object) {
  return useQuery({
    queryKey: qk.bookings(tenantId, filters),
    queryFn:  () => privateApi.bookings.list(filters as any),
    staleTime: 30_000,
  });
}

export function useBooking(id: string) {
  return useQuery({
    queryKey: qk.booking(id),
    queryFn:  () => privateApi.bookings.get(id),
    staleTime: 60_000,
  });
}

export function useCancelBooking(tenantId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, cancelReason }: { id: string; cancelReason?: string }) =>
      privateApi.bookings.cancel(id, { cancelReason }),
    onSuccess: (updated) => {
      qc.setQueryData(qk.booking(updated.id), updated);
      qc.invalidateQueries({ queryKey: qk.bookings(tenantId) });
      qc.invalidateQueries({ queryKey: ['availability', tenantId] });
    },
  });
}

export function useRescheduleBooking(tenantId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, newStartAt }: { id: string; newStartAt: string }) =>
      privateApi.bookings.reschedule(id, { newStartAt }),
    onSuccess: (updated) => {
      qc.setQueryData(qk.booking(updated.id), updated);
      qc.invalidateQueries({ queryKey: qk.bookings(tenantId) });
      qc.invalidateQueries({ queryKey: ['availability', tenantId] });
    },
  });
}

// ─── Error utility ────────────────────────────────────────────────────────────

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

'use client';
import { useState, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { addDays, subDays, startOfDay, endOfDay } from 'date-fns';
import { DayView } from '@/components/calendar/day-view';
import { SidePanel } from '@/components/dashboard/side-panel';
import { StatusBadge } from '@/components/dashboard/data-table';
import { api } from '@/lib/api/client';
import { qk } from '@/lib/api/hooks';
import type { CalendarBooking, CalendarStaff } from '@/components/calendar/calendar.types';

const TENANT_ID = process.env.NEXT_PUBLIC_TENANT_ID!;
// Effective timezone — in production pull from tenant context
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

// ─── Data fetching ────────────────────────────────────────────────────────────

function useDayBookings(date: Date) {
  const from = startOfDay(date).toISOString();
  const to   = endOfDay(date).toISOString();
  return useQuery<CalendarBooking[]>({
    queryKey: ['calendar-bookings', from],
    queryFn:  () => api.get('/api/v1/bookings', { from, to, pageSize: '200' }),
    staleTime: 30_000,
    select: (data: any) => data.data ?? data, // handle paginated or flat
  });
}

// ─── Nav bar ──────────────────────────────────────────────────────────────────

function CalendarNav({ date, onPrev, onNext, onToday }: {
  date: Date; onPrev: () => void; onNext: () => void; onToday: () => void;
}) {
  const isToday = startOfDay(date).getTime() === startOfDay(new Date()).getTime();
  const label = new Intl.DateTimeFormat('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: TZ,
  }).format(date);

  return (
    <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-surface shrink-0">
      <button onClick={onPrev} aria-label="Previous day"
        className="p-1.5 rounded hover:bg-surface-muted text-text-secondary transition-colors">‹</button>
      <button onClick={onNext} aria-label="Next day"
        className="p-1.5 rounded hover:bg-surface-muted text-text-secondary transition-colors">›</button>
      <span className="text-sm font-semibold text-text-primary">{label}</span>
      {!isToday && (
        <button onClick={onToday}
          className="ml-2 text-xs text-brand-600 hover:underline font-medium">
          Today
        </button>
      )}
    </div>
  );
}

// ─── Booking detail in panel ──────────────────────────────────────────────────

function BookingDetail({ booking }: { booking: CalendarBooking }) {
  const fmt = (d: string) => new Intl.DateTimeFormat('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZone: TZ,
  }).format(new Date(d));
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2">
        <StatusBadge status={booking.status} />
      </div>
      {[
        ['Customer', booking.customerName],
        ['Service',  booking.serviceName],
        ['Starts',   fmt(booking.serviceStartAt)],
        ['Ends',     fmt(booking.serviceEndAt)],
        ['Amount',   Number(booking.totalAmount).toLocaleString('en-US', { style: 'currency', currency: booking.currency })],
      ].map(([label, value]) => (
        <div key={label}>
          <p className="text-[11px] text-text-muted font-medium uppercase tracking-wide">{label}</p>
          <p className="text-text-primary mt-0.5">{value}</p>
        </div>
      ))}
    </div>
  );
}

// ─── Calendar page ────────────────────────────────────────────────────────────

export default function CalendarPage() {
  const qc = useQueryClient();
  const [date,     setDate]     = useState(() => new Date());
  const [selected, setSelected] = useState<CalendarBooking | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);

  const { data: bookings = [], isLoading } = useDayBookings(date);
  const { data: staff    = [] }            = useQuery<CalendarStaff[]>({
    queryKey: qk.staff(TENANT_ID),
    queryFn:  () => api.get('/api/v1/staff'),
    staleTime: 120_000,
  });

  // ─── Optimistic drag-reschedule ─────────────────────────────────────────────
  const reschedule = useMutation({
    mutationFn: ({ id, newStartAt }: { id: string; newStartAt: string }) =>
      api.patch(`/api/v1/bookings/${id}/reschedule`, { newStartAt }),

    // Optimistic: update the calendar booking in-place immediately
    onMutate: async ({ id, newStartAt }) => {
      const cacheKey = ['calendar-bookings', startOfDay(date).toISOString()];
      await qc.cancelQueries({ queryKey: cacheKey });
      const snapshot = qc.getQueryData<CalendarBooking[]>(cacheKey);

      qc.setQueryData<CalendarBooking[]>(cacheKey, old => {
        if (!old) return old;
        return old.map(b => {
          if (b.id !== id) return b;
          const delta = new Date(newStartAt).getTime() - new Date(b.serviceStartAt).getTime();
          return {
            ...b,
            serviceStartAt: newStartAt,
            serviceEndAt:   new Date(new Date(b.serviceEndAt).getTime() + delta).toISOString(),
          };
        });
      });
      return { snapshot, cacheKey };
    },

    // Rollback on conflict or error
    onError: (err: any, _vars, ctx) => {
      if (ctx) qc.setQueryData(ctx.cacheKey, ctx.snapshot);
      setConflict(err?.message ?? 'Slot is no longer available. The booking was moved back.');
      setTimeout(() => setConflict(null), 4_000);
    },

    onSettled: (_d, _e, _v, ctx) => {
      if (ctx) qc.invalidateQueries({ queryKey: ctx.cacheKey });
    },
  });

  const handleDrop = useCallback((b: CalendarBooking, newStartAt: Date) => {
    reschedule.mutate({ id: b.id, newStartAt: newStartAt.toISOString() });
  }, []);

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)] -mx-4 sm:-mx-6 lg:-mx-8">
      <CalendarNav
        date={date}
        onPrev={()    => setDate(d => subDays(d, 1))}
        onNext={()    => setDate(d => addDays(d, 1))}
        onToday={()   => setDate(new Date())}
      />

      {/* Conflict toast */}
      {conflict && (
        <div className="mx-4 mt-3 rounded-lg border border-status-error-border bg-status-error-bg
                        px-4 py-2.5 text-sm text-status-error-text" role="alert">
          {conflict}
        </div>
      )}

      {isLoading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="animate-spin w-6 h-6 rounded-full border-2 border-brand-500 border-t-transparent" />
        </div>
      ) : (
        <DayView
          date={date}
          staff={staff}
          bookings={bookings}
          timezone={TZ}
          onBookingClick={setSelected}
          onBookingDrop={handleDrop}
        />
      )}

      <SidePanel open={!!selected} onClose={() => setSelected(null)} title="Booking" width="sm">
        {selected && <BookingDetail booking={selected} />}
      </SidePanel>
    </div>
  );
}

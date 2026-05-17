'use client';
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { TimeGrid } from './time-grid';
import { BookingCard } from './booking-card';
import { CalendarBooking, CalendarStaff, layoutBookings, TOTAL_HEIGHT, STAFF_COL_WIDTH } from './calendar.types';

// ─── Staff column ─────────────────────────────────────────────────────────────

interface StaffColumnProps {
  staff:    CalendarStaff;
  bookings: CalendarBooking[];
  timezone: string;
  date:     string;            // YYYY-MM-DD display label
  onClick:  (b: CalendarBooking) => void;
  onDrop:   (b: CalendarBooking, newStartAt: Date) => void;
}

function StaffColumn({ staff, bookings, timezone, onClick, onDrop }: StaffColumnProps) {
  // Layout bookings to resolve collisions within this column
  const laid = useMemo(() => layoutBookings(bookings), [bookings]);

  return (
    <div
      className="relative border-r border-border shrink-0"
      style={{ width: STAFF_COL_WIDTH, height: TOTAL_HEIGHT }}
      aria-label={`${staff.firstName} ${staff.lastName}`}
    >
      {laid.map(b => (
        <BookingCard
          key={b.id}
          booking={b}
          colIndex={b.colIndex}
          colCount={b.colCount}
          timezone={timezone}
          onClick={onClick}
          onDrop={onDrop}
        />
      ))}
    </div>
  );
}

// ─── Day view header ──────────────────────────────────────────────────────────

function DayViewHeader({ staff, date, timezone }: {
  staff:    CalendarStaff[];
  date:     Date;
  timezone: string;
}) {
  const label = new Intl.DateTimeFormat('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', timeZone: timezone,
  }).format(date);

  return (
    <div className="flex shrink-0 border-b border-border bg-surface sticky top-0 z-30">
      {/* Corner spacer aligns with time label column */}
      <div className="w-14 shrink-0 border-r border-border px-2 py-3">
        <p className="text-[10px] text-text-muted text-center leading-tight">{label.split(',')[0]}</p>
        <p className="text-base font-bold text-text-primary text-center">{date.getDate()}</p>
      </div>

      {/* Staff headers — horizontally scrollable in sync with the grid */}
      <div className="flex overflow-x-auto scrollbar-none">
        {staff.map(s => (
          <div
            key={s.id}
            className="shrink-0 flex items-center gap-2 px-3 py-2 border-r border-border"
            style={{ width: STAFF_COL_WIDTH }}
          >
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
              style={{ backgroundColor: s.color ?? '#0ea5e9' }}
              aria-hidden="true"
            >
              {s.firstName[0]}{s.lastName[0]}
            </span>
            <span className="text-xs font-medium text-text-primary truncate">
              {s.firstName} {s.lastName}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── DayView ──────────────────────────────────────────────────────────────────

interface DayViewProps {
  date:      Date;
  staff:     CalendarStaff[];
  bookings:  CalendarBooking[];
  timezone:  string;
  onBookingClick: (b: CalendarBooking) => void;
  onBookingDrop:  (b: CalendarBooking, newStartAt: Date) => void;
}

export function DayView({ date, staff, bookings, timezone, onBookingClick, onBookingDrop }: DayViewProps) {
  // Group bookings by staffId — avoids per-column filtering in render
  const bookingsByStaff = useMemo(() => {
    const map = new Map<string, CalendarBooking[]>();
    for (const b of bookings) {
      if (!map.has(b.staffId)) map.set(b.staffId, []);
      map.get(b.staffId)!.push(b);
    }
    return map;
  }, [bookings]);

  // Display date as YYYY-MM-DD in the effective timezone
  const dateStr = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(date); // sv-SE = ISO date

  if (!staff.length) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-text-muted">No staff members to display.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      <DayViewHeader staff={staff} date={date} timezone={timezone} />

      {/* Mobile: agenda list instead of dense grid */}
      <div className="md:hidden flex-1 overflow-y-auto p-4 space-y-2">
        {bookings.length === 0
          ? <p className="text-sm text-text-muted text-center py-10">No bookings today.</p>
          : bookings
              .sort((a, b) => new Date(a.serviceStartAt).getTime() - new Date(b.serviceStartAt).getTime())
              .map(b => (
                <button key={b.id} onClick={() => onBookingClick(b)}
                  className="w-full text-left rounded-xl border border-border p-3 hover:border-brand-400 transition-colors">
                  <p className="text-sm font-semibold text-text-primary">{b.customerName}</p>
                  <p className="text-xs text-text-secondary">{b.serviceName}</p>
                  <p className="text-xs text-text-muted mt-0.5">
                    {new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: timezone }).format(new Date(b.serviceStartAt))}
                  </p>
                </button>
              ))}
      </div>

      {/* Desktop: time-grid with staff columns */}
      <div className="hidden md:flex flex-1 min-h-0 overflow-x-auto">
        <TimeGrid timezone={timezone} scrollToNow>
          {staff.map(s => (
            <StaffColumn
              key={s.id}
              staff={s}
              date={dateStr}
              bookings={bookingsByStaff.get(s.id) ?? []}
              timezone={timezone}
              onClick={onBookingClick}
              onDrop={onBookingDrop}
            />
          ))}
        </TimeGrid>
      </div>
    </div>
  );
}

'use client';
import { useState, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { useAvailability } from '@/lib/api/hooks';
import { useBookingStore } from '../store';
import type { SlotResult } from '@/lib/api/client';

// ─── Calendar helpers ─────────────────────────────────────────────────────────

function buildCalendarDays(year: number, month: number): (Date | null)[] {
  const firstDow   = new Date(year, month, 1).getDay();        // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = Array(firstDow).fill(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  return cells;
}

function toLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatSlotTime(utcStr: string, tz: string): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz,
  }).format(new Date(utcStr));
}

const DOW_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTH_LABELS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

// ─── Slot grid ────────────────────────────────────────────────────────────────

function SlotGrid({ slots, selectedSlot, timezone, onSelect }: {
  slots:         SlotResult[];
  selectedSlot?: SlotResult;
  timezone:      string;
  onSelect:      (slot: SlotResult) => void;
}) {
  if (!slots.length) {
    return (
      <p className="text-sm text-text-muted text-center py-6">
        No availability on this date. Try another day.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-3 gap-2 mt-4">
      {slots.map((slot) => {
        const isSelected = selectedSlot?.serviceStartAt === slot.serviceStartAt;
        return (
          <button
            key={slot.serviceStartAt}
            onClick={() => onSelect(slot)}
            aria-pressed={isSelected}
            className={cn(
              'rounded-lg py-2.5 text-sm font-medium border transition-all duration-100',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
              isSelected
                ? 'bg-brand-500 border-brand-500 text-white'
                : 'bg-surface border-border text-text-primary hover:border-brand-400 hover:text-brand-600',
            )}
          >
            {formatSlotTime(slot.serviceStartAt, timezone)}
          </button>
        );
      })}
    </div>
  );
}

// ─── Slot step ────────────────────────────────────────────────────────────────

export function SlotStep() {
  const { tenantId, service, staff, slot: selectedSlot, date: selectedDate, selectSlot } = useBookingStore();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const today   = new Date();
  const [year,  setYear]  = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [date,  setDate]  = useState<string | null>(null);

  const calDays = useMemo(() => buildCalendarDays(year, month), [year, month]);

  const { data: slots, isLoading, isError } = useAvailability(
    { tenantId, staffId: staff?.id ?? '', serviceId: service?.id ?? '', date: date ?? '' },
    { enabled: !!date && !!staff?.id && !!service?.id },
  );

  function prevMonth() {
    if (month === 0) { setYear(y => y - 1); setMonth(11); }
    else setMonth(m => m - 1);
    setDate(null);
  }
  function nextMonth() {
    if (month === 11) { setYear(y => y + 1); setMonth(0); }
    else setMonth(m => m + 1);
    setDate(null);
  }

  return (
    <div>
      <h2 className="text-base font-semibold text-text-primary mb-4">Pick a date & time</h2>

      {/* Month header */}
      <div className="flex items-center justify-between mb-3">
        <button onClick={prevMonth} className="p-1.5 rounded hover:bg-surface-muted transition-colors text-text-secondary"
          aria-label="Previous month">‹</button>
        <span className="text-sm font-semibold text-text-primary">
          {MONTH_LABELS[month]} {year}
        </span>
        <button onClick={nextMonth} className="p-1.5 rounded hover:bg-surface-muted transition-colors text-text-secondary"
          aria-label="Next month">›</button>
      </div>

      {/* DOW labels */}
      <div className="grid grid-cols-7 mb-1">
        {DOW_LABELS.map(d => (
          <span key={d} className="text-center text-[10px] font-medium text-text-muted py-1">{d}</span>
        ))}
      </div>

      {/* Days grid */}
      <div className="grid grid-cols-7 gap-0.5">
        {calDays.map((day, i) => {
          if (!day) return <span key={`e-${i}`} />;
          const isPast   = day < new Date(today.getFullYear(), today.getMonth(), today.getDate());
          const dateStr  = toLocalDate(day);
          const isSelected = dateStr === date;

          return (
            <button
              key={dateStr}
              disabled={isPast}
              onClick={() => setDate(dateStr)}
              aria-label={dateStr}
              aria-pressed={isSelected}
              className={cn(
                'h-9 w-full rounded-lg text-sm font-medium transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                isPast    && 'text-text-muted cursor-not-allowed opacity-40',
                !isPast   && !isSelected && 'text-text-primary hover:bg-brand-50 hover:text-brand-600',
                isSelected && 'bg-brand-500 text-white',
              )}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>

      {/* Slot grid */}
      {date && (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-xs text-text-muted mb-1">
            Times shown in {timezone.replace(/_/g, ' ')}
          </p>
          {isLoading && (
            <div className="grid grid-cols-3 gap-2 mt-2">
              {[1,2,3,4,5,6].map(i => (
                <div key={i} className="animate-pulse h-10 bg-surface-elevated rounded-lg" />
              ))}
            </div>
          )}
          {isError && (
            <p className="text-sm text-status-error text-center py-4">
              Could not load availability. Please try again.
            </p>
          )}
          {!isLoading && !isError && (
            <SlotGrid
              slots={slots ?? []}
              selectedSlot={selectedSlot ?? undefined}
              timezone={timezone}
              onSelect={(s) => selectSlot(date, s)}
            />
          )}
        </div>
      )}
    </div>
  );
}

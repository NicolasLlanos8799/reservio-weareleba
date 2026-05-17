'use client';
import { memo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { CalendarBooking, HOUR_HEIGHT, SNAP_MINUTES, computeBookingY } from './calendar.types';
import { addMinutes } from 'date-fns';

const STATUS_BG: Record<string, string> = {
  CONFIRMED:       'bg-status-success-bg       border-status-success-border',
  PENDING_PAYMENT: 'bg-status-warning-bg       border-status-warning-border',
  COMPLETED:       'bg-status-info-bg          border-status-info-border',
  CANCELLED:       'bg-surface-elevated        border-border   opacity-50',
  NO_SHOW:         'bg-surface-elevated        border-border   opacity-50',
};

interface BookingCardProps {
  booking:    CalendarBooking;
  colIndex:   number;
  colCount:   number;
  timezone:   string;
  onClick:    (b: CalendarBooking) => void;
  onDrop:     (b: CalendarBooking, newStartAt: Date) => void;
}

function BookingCardInner({ booking, colIndex, colCount, timezone, onClick, onDrop }: BookingCardProps) {
  const { top, height } = computeBookingY(booking, timezone);

  const isDragging  = useRef(false);
  const pointerStart = useRef(0);
  const [dragDeltaY, setDragDeltaY] = useState(0);

  const left  = `${(colIndex / colCount) * 100}%`;
  const width = `calc(${100 / colCount}% - 4px)`;

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).dataset.handle !== 'drag') return;
    e.preventDefault();
    isDragging.current  = true;
    pointerStart.current = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!isDragging.current) return;
    setDragDeltaY(e.clientY - pointerStart.current);
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!isDragging.current) return;
    isDragging.current = false;

    const dy           = e.clientY - pointerStart.current;
    const minutesDelta = Math.round((dy / HOUR_HEIGHT) * 60 / SNAP_MINUTES) * SNAP_MINUTES;
    setDragDeltaY(0);

    if (Math.abs(minutesDelta) >= SNAP_MINUTES) {
      onDrop(booking, addMinutes(new Date(booking.serviceStartAt), minutesDelta));
    }
  }

  const appliedTop = top + dragDeltaY;
  const isBeingDragged = dragDeltaY !== 0;

  return (
    <div
      role="button"
      aria-label={`${booking.customerName} — ${booking.serviceName}`}
      tabIndex={0}
      onClick={() => !isBeingDragged && onClick(booking)}
      onKeyDown={e => e.key === 'Enter' && onClick(booking)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      className={cn(
        'absolute rounded-lg border-l-2 px-2 py-1 overflow-hidden select-none',
        'cursor-pointer transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
        STATUS_BG[booking.status] ?? STATUS_BG.CONFIRMED,
        isBeingDragged ? 'shadow-modal z-30 opacity-90 cursor-grabbing' : 'z-10 hover:z-20 hover:shadow-card',
      )}
      style={{
        top:         appliedTop,
        height:      height - 2,
        left,
        width,
        borderLeftColor: booking.staffColor ?? '#0ea5e9',
        willChange: isBeingDragged ? 'transform' : undefined,
      }}
    >
      {/* Drag handle — only element that initiates drag */}
      <div
        data-handle="drag"
        aria-hidden="true"
        className="absolute top-0 left-0 right-0 h-4 cursor-grab active:cursor-grabbing"
        title="Drag to reschedule"
      />

      {/* Content */}
      <p className="text-[11px] font-semibold text-text-primary leading-tight truncate pointer-events-none">
        {booking.customerName}
      </p>
      {height > 44 && (
        <p className="text-[10px] text-text-secondary truncate pointer-events-none mt-0.5">
          {booking.serviceName}
        </p>
      )}
      {height > 60 && (
        <p className="text-[10px] text-text-muted pointer-events-none">
          {Number(booking.totalAmount).toLocaleString('en-US', { style: 'currency', currency: booking.currency })}
        </p>
      )}
    </div>
  );
}

// Memo: only re-render when booking data or drag state changes
export const BookingCard = memo(BookingCardInner, (prev, next) =>
  prev.booking.id        === next.booking.id &&
  prev.booking.status    === next.booking.status &&
  prev.booking.serviceStartAt === next.booking.serviceStartAt &&
  prev.colIndex === next.colIndex &&
  prev.colCount === next.colCount,
);

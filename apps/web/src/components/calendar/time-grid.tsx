'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  HOUR_HEIGHT, DAY_START_HOUR, DAY_END_HOUR, TOTAL_HEIGHT,
  utcToLocalMinutes, minutesToY,
} from './calendar.types';

const HOURS = Array.from(
  { length: DAY_END_HOUR - DAY_START_HOUR },
  (_, i) => DAY_START_HOUR + i,
);

// ─── Current-time indicator ───────────────────────────────────────────────────

function CurrentTimeBar({ timezone }: { timezone: string }) {
  const [top, setTop] = useState<number | null>(null);

  function update() {
    const now      = new Date().toISOString();
    const localMin = utcToLocalMinutes(now, timezone);
    if (localMin < DAY_START_HOUR * 60 || localMin > DAY_END_HOUR * 60) {
      setTop(null);
      return;
    }
    setTop(minutesToY(localMin));
  }

  useEffect(() => {
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, [timezone]);

  if (top === null) return null;
  return (
    <div
      className="absolute left-0 right-0 z-20 pointer-events-none"
      style={{ top }}
      aria-hidden="true"
    >
      <div className="flex items-center">
        <div className="w-2 h-2 rounded-full bg-red-500 shrink-0 -translate-y-px" />
        <div className="flex-1 h-px bg-red-500" />
      </div>
    </div>
  );
}

// ─── TimeGrid ─────────────────────────────────────────────────────────────────
// The outer scroll container + sticky time-label column + hour lines.
// Children (booking cards, staff columns) are rendered inside the body.

interface TimeGridProps {
  timezone:        string;
  children:        ReactNode;        // staff columns go here
  scrollToNow?:    boolean;
}

export function TimeGrid({ timezone, children, scrollToNow = true }: TimeGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Scroll to 1 hour before current local time on mount
  useEffect(() => {
    if (!scrollToNow || !scrollRef.current) return;
    const now      = new Date().toISOString();
    const localMin = utcToLocalMinutes(now, timezone);
    const y        = Math.max(0, minutesToY(localMin) - HOUR_HEIGHT);
    scrollRef.current.scrollTop = y;
  }, []);

  return (
    // Outer: clips overflow, enables scroll
    <div ref={scrollRef} className="relative overflow-auto flex-1" style={{ maxHeight: '100%' }}>
      <div className="flex" style={{ minHeight: TOTAL_HEIGHT }}>

        {/* Time labels — sticky left */}
        <div className="sticky left-0 z-10 bg-surface shrink-0 w-14 border-r border-border select-none">
          {HOURS.map(h => (
            <div key={h}
              className="relative"
              style={{ height: HOUR_HEIGHT }}>
              <span className="absolute -top-2 right-2 text-[10px] text-text-muted font-medium leading-none">
                {h === 12 ? '12 PM' : h < 12 ? `${h} AM` : `${h - 12} PM`}
              </span>
            </div>
          ))}
        </div>

        {/* Grid body — relative container for hour lines + booking cards */}
        <div className="relative flex-1 min-w-0">
          {/* Hour lines */}
          {HOURS.map(h => (
            <div key={h}
              className="absolute left-0 right-0 border-t border-border/60"
              style={{ top: (h - DAY_START_HOUR) * HOUR_HEIGHT }}
              aria-hidden="true"
            />
          ))}

          {/* Current time indicator */}
          <CurrentTimeBar timezone={timezone} />

          {/* Staff columns (passed as children) */}
          <div className="absolute inset-0 flex">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

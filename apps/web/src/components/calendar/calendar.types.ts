// ─── Constants ────────────────────────────────────────────────────────────────

export const HOUR_HEIGHT    = 64;         // px per hour — change here propagates everywhere
export const DAY_START_HOUR = 7;          // 07:00
export const DAY_END_HOUR   = 22;         // 22:00
export const SNAP_MINUTES   = 15;         // drag snapping resolution
export const TOTAL_HEIGHT   = (DAY_END_HOUR - DAY_START_HOUR) * HOUR_HEIGHT; // px
export const STAFF_COL_WIDTH = 180;       // px per staff column

// ─── Domain types ─────────────────────────────────────────────────────────────

export interface CalendarBooking {
  id:              string;
  staffId:         string;
  serviceStartAt:  string;   // ISO UTC
  serviceEndAt:    string;   // ISO UTC
  bookingStartAt:  string;   // ISO UTC — buffer-inclusive
  bookingEndAt:    string;   // ISO UTC — buffer-inclusive
  status:          string;
  customerName:    string;
  serviceName:     string;
  totalAmount:     string;
  currency:        string;
  staffColor?:     string;
}

export interface CalendarStaff {
  id:        string;
  firstName: string;
  lastName:  string;
  color?:    string;
}

// Position of a booking card within the time grid (px from top of grid)
export interface GridPosition {
  top:    number;
  height: number;
  left:   number;   // as fraction 0–1 within the column
  width:  number;   // as fraction 0–1
}

// ─── Grid math ────────────────────────────────────────────────────────────────

/** Convert a UTC Date string to local minutes-from-midnight in the given timezone */
export function utcToLocalMinutes(utcStr: string, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', minute: 'numeric', hour12: false, timeZone: timezone,
  }).formatToParts(new Date(utcStr));
  const h = parseInt(parts.find(p => p.type === 'hour')!.value);
  const m = parseInt(parts.find(p => p.type === 'minute')!.value);
  return h * 60 + m;
}

/** Convert minutes-from-midnight to px from top of the day grid */
export function minutesToY(localMinutes: number): number {
  return ((localMinutes - DAY_START_HOUR * 60) / 60) * HOUR_HEIGHT;
}

/** Inverse: px from top → minutes-from-midnight in local tz */
export function yToMinutes(y: number): number {
  return Math.round(((y / HOUR_HEIGHT) * 60 + DAY_START_HOUR * 60) / SNAP_MINUTES) * SNAP_MINUTES;
}

/** Compute top + height of a booking card (px, within one staff column) */
export function computeBookingY(b: CalendarBooking, timezone: string): { top: number; height: number } {
  const startMin = utcToLocalMinutes(b.serviceStartAt, timezone);
  const endMin   = utcToLocalMinutes(b.serviceEndAt,   timezone);
  return {
    top:    minutesToY(startMin),
    height: Math.max(((endMin - startMin) / 60) * HOUR_HEIGHT, 28),
  };
}

// ─── Collision layout ─────────────────────────────────────────────────────────
// Assigns a column index and total-columns count to each overlapping booking.
// Bookings that don't overlap get the full column width.

export interface LayoutBooking extends CalendarBooking {
  colIndex:  number;
  colCount:  number;
}

export function layoutBookings(bookings: CalendarBooking[]): LayoutBooking[] {
  if (!bookings.length) return [];

  const sorted = [...bookings].sort(
    (a, b) => new Date(a.serviceStartAt).getTime() - new Date(b.serviceStartAt).getTime(),
  );

  // columns[i] = end time (ms) of last booking placed in column i
  const columns: number[] = [];
  const result: LayoutBooking[] = [];

  for (const b of sorted) {
    const start = new Date(b.serviceStartAt).getTime();
    const end   = new Date(b.serviceEndAt).getTime();
    let placed  = false;

    for (let ci = 0; ci < columns.length; ci++) {
      if (columns[ci] <= start) {
        columns[ci] = end;
        result.push({ ...b, colIndex: ci, colCount: 0 });
        placed = true;
        break;
      }
    }
    if (!placed) {
      columns.push(end);
      result.push({ ...b, colIndex: columns.length - 1, colCount: 0 });
    }
  }

  const totalCols = columns.length;
  return result.map(b => ({ ...b, colCount: totalCols }));
}

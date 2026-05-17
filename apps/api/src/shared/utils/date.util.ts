import { addMinutes } from 'date-fns';
import { fromZonedTime, toZonedTime, format } from 'date-fns-tz';
import { DayOfWeek } from '@prisma/client';

const JS_DAY_MAP: Record<number, DayOfWeek> = {
  0: DayOfWeek.SUN,
  1: DayOfWeek.MON,
  2: DayOfWeek.TUE,
  3: DayOfWeek.WED,
  4: DayOfWeek.THU,
  5: DayOfWeek.FRI,
  6: DayOfWeek.SAT,
};

/**
 * Convert minutes-from-midnight in a local timezone to a UTC Date.
 * dateStr: YYYY-MM-DD as it appears in the given timezone.
 */
export function localMinutesToUtc(dateStr: string, minutes: number, timezone: string): Date {
  const localDatetime = `${dateStr}T00:00:00`;
  const midnight = fromZonedTime(localDatetime, timezone);
  return addMinutes(midnight, minutes);
}

/**
 * Return YYYY-MM-DD string for a UTC Date in the given timezone.
 */
export function utcToLocalDate(utcDate: Date, timezone: string): string {
  return format(toZonedTime(utcDate, timezone), 'yyyy-MM-dd');
}

/**
 * Return the Prisma DayOfWeek for a YYYY-MM-DD date string in the given timezone.
 * Uses noon to avoid DST-at-midnight ambiguity.
 */
export function localDayOfWeek(dateStr: string, timezone: string): DayOfWeek {
  const noonUtc = fromZonedTime(`${dateStr}T12:00:00`, timezone);
  const local = toZonedTime(noonUtc, timezone);
  return JS_DAY_MAP[local.getDay()];
}

/**
 * Resolve effective timezone: location overrides tenant.
 */
export function effectiveTimezone(
  tenantTimezone: string,
  locationTimezone?: string | null,
): string {
  return locationTimezone ?? tenantTimezone;
}

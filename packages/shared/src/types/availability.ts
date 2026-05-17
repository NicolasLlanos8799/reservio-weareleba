export type DayOfWeek = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export interface AvailabilitySlot {
  staffId: string;
  start: string;
  end: string;
}

export interface AvailabilityQuery {
  tenantId: string;
  serviceId: string;
  staffId?: string;
  from: string; // YYYY-MM-DD
  to: string;   // YYYY-MM-DD
  timezone: string;
}

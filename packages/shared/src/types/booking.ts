export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export type PaymentStatus =
  | 'PENDING'
  | 'CAPTURED'
  | 'FAILED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED';

export interface TimeSlot {
  start: string; // ISO 8601 UTC
  end: string;   // ISO 8601 UTC
  available: boolean;
}

export interface BookingCreatePayload {
  tenantId: string;
  serviceId: string;
  staffId: string;
  startAt: string; // ISO 8601 UTC
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  notes?: string;
}

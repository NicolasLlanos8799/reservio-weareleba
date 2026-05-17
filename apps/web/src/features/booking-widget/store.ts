import { create } from 'zustand';
import { Service, StaffMember, SlotResult } from '@/lib/api/client';

// ─── Step machine ─────────────────────────────────────────────────────────────

export type BookingStep =
  | 'service'       // 1. Pick service
  | 'staff'         // 2. Pick staff member
  | 'slot'          // 3. Pick date + time slot
  | 'details'       // 4. Enter customer info
  | 'payment'       // 5. Stripe payment
  | 'confirmation'; // 6. Success screen

const STEP_ORDER: BookingStep[] = [
  'service', 'staff', 'slot', 'details', 'payment', 'confirmation',
];

// ─── State shape ──────────────────────────────────────────────────────────────

interface CustomerDetails {
  firstName: string;
  lastName:  string;
  email:     string;
  phone?:    string;
  notes?:    string;
}

interface BookingWidgetState {
  // Config (set once on mount)
  tenantId:   string;
  tenantSlug: string;

  // Step machine
  step:       BookingStep;

  // Accumulated selections
  service?:      Service;
  staff?:        StaffMember;
  date?:         string;       // YYYY-MM-DD local
  slot?:         SlotResult;
  customer?:     CustomerDetails;

  // Post-payment
  bookingId?:             string;
  paymentIntentSecret?:   string;
  idempotencyKey:         string;   // stable UUID per widget session

  // Actions
  init:           (tenantId: string, tenantSlug: string) => void;
  selectService:  (service: Service)      => void;
  selectStaff:    (staff: StaffMember)    => void;
  selectSlot:     (date: string, slot: SlotResult) => void;
  setCustomer:    (details: CustomerDetails) => void;
  setPaymentIntent: (secret: string)      => void;
  confirm:        (bookingId: string)     => void;
  back:           ()                      => void;
  reset:          ()                      => void;
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useBookingStore = create<BookingWidgetState>((set, get) => ({
  tenantId:       '',
  tenantSlug:     '',
  step:           'service',
  idempotencyKey: crypto.randomUUID(),

  init: (tenantId, tenantSlug) =>
    set({ tenantId, tenantSlug, step: 'service', idempotencyKey: crypto.randomUUID() }),

  selectService: (service) =>
    set({ service, staff: undefined, slot: undefined, date: undefined, step: 'staff' }),

  selectStaff: (staff) =>
    set({ staff, slot: undefined, date: undefined, step: 'slot' }),

  selectSlot: (date, slot) =>
    set({ date, slot, step: 'details' }),

  setCustomer: (customer) =>
    set({ customer, step: 'payment' }),

  setPaymentIntent: (paymentIntentSecret) =>
    set({ paymentIntentSecret }),

  confirm: (bookingId) =>
    set({ bookingId, step: 'confirmation' }),

  back: () => {
    const { step } = get();
    const idx = STEP_ORDER.indexOf(step);
    if (idx > 0) set({ step: STEP_ORDER[idx - 1] });
  },

  reset: () =>
    set({
      step:               'service',
      service:            undefined,
      staff:              undefined,
      date:               undefined,
      slot:               undefined,
      customer:           undefined,
      bookingId:          undefined,
      paymentIntentSecret: undefined,
      idempotencyKey:     crypto.randomUUID(),
    }),
}));

// ─── Selectors (prevent unnecessary re-renders) ───────────────────────────────

export const selectStep          = (s: BookingWidgetState) => s.step;
export const selectService       = (s: BookingWidgetState) => s.service;
export const selectStaff         = (s: BookingWidgetState) => s.staff;
export const selectSlot          = (s: BookingWidgetState) => s.slot;
export const selectCustomer      = (s: BookingWidgetState) => s.customer;
export const selectBookingResult = (s: BookingWidgetState) => ({ bookingId: s.bookingId, step: s.step });

export function useBookingStep()     { return useBookingStore(selectStep); }
export function useSelectedService() { return useBookingStore(selectService); }
export function useSelectedStaff()   { return useBookingStore(selectStaff); }
export function useSelectedSlot()    { return useBookingStore(selectSlot); }

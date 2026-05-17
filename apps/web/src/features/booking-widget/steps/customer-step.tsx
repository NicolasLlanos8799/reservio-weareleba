'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { cn } from '@/lib/utils';
import { useCreateBooking, isApiError } from '@/lib/api/hooks';
import { useBookingStore } from '../store';

// ─── Schema ───────────────────────────────────────────────────────────────────

const schema = z.object({
  firstName: z.string().min(1, 'Required'),
  lastName:  z.string().min(1, 'Required'),
  email:     z.string().email('Enter a valid email'),
  phone:     z.string().optional(),
  notes:     z.string().max(500).optional(),
});
type FormData = z.infer<typeof schema>;

// ─── Field ────────────────────────────────────────────────────────────────────

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium text-text-primary">{label}</label>
      {children}
      {error && <p className="text-xs text-status-error-text">{error}</p>}
    </div>
  );
}

const inputCls = (err?: string) => cn(
  'w-full rounded-lg border px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted',
  'focus:outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-500/20 transition-all',
  err ? 'border-status-error-border' : 'border-border',
);

// ─── Details form ─────────────────────────────────────────────────────────────

function DetailsForm() {
  const { tenantId, staff, service, slot, idempotencyKey, setCustomer } = useBookingStore();
  const createBooking = useCreateBooking(tenantId);

  const { register, handleSubmit, formState: { errors, isSubmitting }, setError } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  async function onSubmit(data: FormData) {
    if (!slot || !staff || !service) return;
    setCustomer(data);

    try {
      await createBooking.mutateAsync({
        staffId:        staff.id,
        serviceId:      service.id,
        customerId:     '', // resolved server-side by email lookup/upsert
        startAt:        slot.serviceStartAt,
        idempotencyKey,
        notes:          data.notes,
      });
    } catch (err) {
      if (isApiError(err) && err.isConflict) {
        setError('root', {
          message: 'This slot was just taken. Please go back and choose another time.',
        });
      } else if (isApiError(err) && err.isValidation) {
        setError('root', { message: err.message });
      } else {
        setError('root', { message: 'Something went wrong. Please try again.' });
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <h2 className="text-base font-semibold text-text-primary">Your details</h2>

      <div className="grid grid-cols-2 gap-3">
        <Field label="First name" error={errors.firstName?.message}>
          <input {...register('firstName')} placeholder="Jane"
            className={inputCls(errors.firstName?.message)} autoComplete="given-name" />
        </Field>
        <Field label="Last name" error={errors.lastName?.message}>
          <input {...register('lastName')} placeholder="Smith"
            className={inputCls(errors.lastName?.message)} autoComplete="family-name" />
        </Field>
      </div>
      <Field label="Email" error={errors.email?.message}>
        <input {...register('email')} type="email" placeholder="jane@example.com"
          className={inputCls(errors.email?.message)} autoComplete="email" />
      </Field>
      <Field label="Phone (optional)" error={errors.phone?.message}>
        <input {...register('phone')} type="tel" placeholder="+1 555 000 0000"
          className={inputCls(errors.phone?.message)} autoComplete="tel" />
      </Field>
      <Field label="Notes (optional)">
        <textarea {...register('notes')} rows={2} placeholder="Anything we should know?"
          className={cn(inputCls(), 'resize-none')} />
      </Field>

      {errors.root && (
        <div className="rounded-lg border border-status-error-border bg-status-error-bg px-4 py-3">
          <p className="text-sm text-status-error-text">{errors.root.message}</p>
          {errors.root.message?.includes('slot was just taken') && (
            <button type="button" onClick={() => window.history.back()}
              className="text-sm font-medium text-brand-600 mt-1 underline">
              Choose another time
            </button>
          )}
        </div>
      )}

      {/* Sticky CTA — visible above mobile keyboard */}
      <div className="sticky bottom-0 bg-surface pt-2 -mx-6 px-6 pb-1">
        <button
          type="submit"
          disabled={isSubmitting}
          className={cn(
            'w-full rounded-xl py-3 text-sm font-semibold text-white transition-all',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
            isSubmitting ? 'bg-brand-300 cursor-not-allowed' : 'bg-brand-500 hover:bg-brand-600 active:scale-[0.98]',
          )}
        >
          {isSubmitting ? 'Confirming…' : 'Continue to payment'}
        </button>
      </div>
    </form>
  );
}

// ─── Confirmation ─────────────────────────────────────────────────────────────

function Confirmation() {
  const { service, staff, slot, bookingId, reset } = useBookingStore();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const time = slot ? new Intl.DateTimeFormat('en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZone: tz,
  }).format(new Date(slot.serviceStartAt)) : '';

  return (
    <div className="text-center py-6 space-y-4">
      <div className="mx-auto w-14 h-14 rounded-full bg-status-success-bg flex items-center justify-center">
        <span className="text-2xl">✓</span>
      </div>
      <div>
        <h2 className="text-lg font-semibold text-text-primary">Booking confirmed!</h2>
        <p className="text-sm text-text-secondary mt-1">{service?.name} with {staff?.firstName}</p>
        <p className="text-sm text-text-muted mt-0.5">{time}</p>
      </div>
      <p className="text-xs text-text-muted">Confirmation sent to your email.</p>
      <p className="text-xs text-text-muted font-mono">#{bookingId?.slice(-8).toUpperCase()}</p>
      <button onClick={reset} className="text-sm text-brand-600 hover:underline font-medium">
        Book another appointment
      </button>
    </div>
  );
}

// ─── Payment placeholder ──────────────────────────────────────────────────────
// Stripe Elements mounted here. PaymentService returns client_secret after booking creation.
// Full Stripe Elements integration follows Stripe's official Next.js guide.

function PaymentMount() {
  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold text-text-primary">Payment</h2>
      {/* Mount point: <Elements stripe={stripePromise} options={{ clientSecret }}>
            <PaymentElement />
          </Elements>
          Handled by stripe.confirmPayment() → redirect or inline result.  */}
      <div id="stripe-payment-element" className="min-h-[120px] flex items-center justify-center
        border border-dashed border-border rounded-xl text-text-muted text-sm">
        Payment element mounts here
      </div>
    </div>
  );
}

// ─── Unified step export ──────────────────────────────────────────────────────

export function CustomerStep({ mode }: { mode: 'details' | 'payment' | 'confirmation' }) {
  if (mode === 'confirmation') return <Confirmation />;
  if (mode === 'payment')      return <PaymentMount />;
  return <DetailsForm />;
}

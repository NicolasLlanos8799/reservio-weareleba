'use client';
import { useEffect } from 'react';
import { cn } from '@/lib/utils';
import { useBookingStore, BookingStep } from './store';
import { ServiceStaffStep } from './steps/service-staff-step';
import { SlotStep }         from './steps/slot-step';
import { CustomerStep }     from './steps/customer-step';

// ─── Progress config ──────────────────────────────────────────────────────────

const STEPS: BookingStep[] = ['service', 'staff', 'slot', 'details', 'payment', 'confirmation'];
const LABELS = ['Service', 'Staff', 'Time', 'Details', 'Payment', 'Done'];

function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-surface-elevated', className)} />;
}

function WidgetSkeleton() {
  return (
    <div className="space-y-3 p-6">
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-20 w-full" />
    </div>
  );
}

// ─── Widget shell ─────────────────────────────────────────────────────────────

export interface BookingWidgetProps {
  tenantId:   string;
  tenantSlug: string;
  tenantName?: string;
  /** Pre-select a service, skipping step 1 */
  serviceId?: string;
  onComplete?: (bookingId: string) => void;
  className?: string;
}

export function BookingWidget({
  tenantId, tenantSlug, tenantName, serviceId, onComplete, className,
}: BookingWidgetProps) {
  const { init, back, step, bookingId } = useBookingStore();
  const idx        = STEPS.indexOf(step);
  const isComplete = step === 'confirmation';
  const progress   = ((idx + 1) / (STEPS.length - 1)) * 100;

  useEffect(() => { init(tenantId, tenantSlug); }, [tenantId, tenantSlug]);
  useEffect(() => { if (isComplete && bookingId) onComplete?.(bookingId); }, [isComplete, bookingId]);

  return (
    <div className={cn(
      'flex flex-col bg-surface rounded-2xl shadow-modal overflow-hidden w-full max-w-md mx-auto',
      'min-h-[480px]',
      className,
    )}>
      {/* Header */}
      {tenantName && (
        <div className="px-6 pt-5 pb-0">
          <p className="text-xs font-medium text-text-muted uppercase tracking-widest">{tenantName}</p>
        </div>
      )}

      {/* Progress bar */}
      {!isComplete && (
        <div className="px-6 pt-4 pb-2" role="progressbar" aria-valuenow={idx + 1} aria-valuemax={STEPS.length - 1}>
          <div className="h-1 bg-surface-elevated rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-500 rounded-full transition-all duration-500 ease-smooth"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex justify-between mt-1.5">
            {LABELS.slice(0, -1).map((label, i) => (
              <span key={label} className={cn(
                'text-[10px] font-medium transition-colors',
                i <= idx ? 'text-brand-600' : 'text-text-muted',
              )}>
                {label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Step panel */}
      <div className="flex-1 overflow-y-auto px-6 pt-4 pb-4">
        {step === 'service'      && <ServiceStaffStep mode="service" />}
        {step === 'staff'        && <ServiceStaffStep mode="staff"   />}
        {step === 'slot'         && <SlotStep />}
        {step === 'details'      && <CustomerStep mode="details" />}
        {step === 'payment'      && <CustomerStep mode="payment" />}
        {step === 'confirmation' && <CustomerStep mode="confirmation" />}
      </div>

      {/* Back nav — sticky above mobile keyboard */}
      {!isComplete && step !== 'service' && (
        <div className="px-6 pb-5 pt-1 border-t border-border">
          <button
            onClick={back}
            className="text-sm text-text-secondary hover:text-text-primary transition-colors
                       focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
          >
            ← Back
          </button>
        </div>
      )}
    </div>
  );
}

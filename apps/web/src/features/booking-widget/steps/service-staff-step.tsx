'use client';
import { cn } from '@/lib/utils';
import { useServices, useStaff } from '@/lib/api/hooks';
import { useBookingStore, useSelectedService } from '../store';
import type { Service, StaffMember } from '@/lib/api/client';

function CardSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-border p-4 space-y-2">
      <div className="h-3.5 w-1/2 bg-surface-elevated rounded" />
      <div className="h-3 w-1/3 bg-surface-elevated rounded" />
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="py-10 text-center">
      <p className="text-sm text-text-muted">{message}</p>
    </div>
  );
}

// ─── Service cards ────────────────────────────────────────────────────────────

function ServiceCard({ service, selected, onSelect }: {
  service:  Service;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'w-full text-left rounded-xl border p-4 transition-all duration-150',
        'hover:border-brand-400 hover:shadow-card focus-visible:outline-none',
        'focus-visible:ring-2 focus-visible:ring-brand-500',
        'min-h-[68px]',   // minimum touch target
        selected
          ? 'border-brand-500 bg-brand-50 shadow-input'
          : 'border-border bg-surface',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={cn('text-sm font-semibold truncate', selected ? 'text-brand-700' : 'text-text-primary')}>
            {service.name}
          </p>
          <p className="text-xs text-text-secondary mt-0.5">{service.durationMin} min</p>
        </div>
        <span className={cn('text-sm font-semibold shrink-0', selected ? 'text-brand-700' : 'text-text-primary')}>
          {Number(service.price).toLocaleString('en-US', { style: 'currency', currency: service.currency })}
        </span>
      </div>
      {service.description && (
        <p className="text-xs text-text-muted mt-1.5 line-clamp-2">{service.description}</p>
      )}
    </button>
  );
}

// ─── Staff cards ──────────────────────────────────────────────────────────────

function StaffCard({ staff, selected, onSelect }: {
  staff:    StaffMember;
  selected: boolean;
  onSelect: () => void;
}) {
  const initials = `${staff.firstName[0]}${staff.lastName[0]}`.toUpperCase();

  return (
    <button
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'w-full flex items-center gap-3 rounded-xl border p-4 text-left transition-all duration-150',
        'hover:border-brand-400 hover:shadow-card focus-visible:outline-none',
        'focus-visible:ring-2 focus-visible:ring-brand-500 min-h-[68px]',
        selected ? 'border-brand-500 bg-brand-50 shadow-input' : 'border-border bg-surface',
      )}
    >
      <span
        className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold text-white shrink-0"
        style={{ backgroundColor: staff.color ?? '#0ea5e9' }}
        aria-hidden="true"
      >
        {initials}
      </span>
      <div className="min-w-0">
        <p className={cn('text-sm font-semibold', selected ? 'text-brand-700' : 'text-text-primary')}>
          {staff.firstName} {staff.lastName}
        </p>
      </div>
      {selected && (
        <span className="ml-auto text-brand-500" aria-hidden="true">✓</span>
      )}
    </button>
  );
}

// ─── Step ─────────────────────────────────────────────────────────────────────

export function ServiceStaffStep({ mode }: { mode: 'service' | 'staff' }) {
  const { tenantId, service, staff, selectService, selectStaff } = useBookingStore();
  const { data: services, isLoading: loadingServices } = useServices(tenantId);
  const { data: staffList, isLoading: loadingStaff }   = useStaff(tenantId);

  const isLoading = mode === 'service' ? loadingServices : loadingStaff;

  return (
    <div className="space-y-2">
      <h2 className="text-base font-semibold text-text-primary mb-4">
        {mode === 'service' ? 'Select a service' : 'Select a team member'}
      </h2>

      {isLoading && (
        <div className="space-y-2">
          {[1, 2, 3].map(i => <CardSkeleton key={i} />)}
        </div>
      )}

      {!isLoading && mode === 'service' && (
        services?.length
          ? <div className="space-y-2">
              {services.map(s => (
                <ServiceCard key={s.id} service={s} selected={service?.id === s.id}
                  onSelect={() => selectService(s)} />
              ))}
            </div>
          : <EmptyState message="No services available at this time." />
      )}

      {!isLoading && mode === 'staff' && (
        staffList?.length
          ? <div className="space-y-2">
              {staffList.map(m => (
                <StaffCard key={m.id} staff={m} selected={staff?.id === m.id}
                  onSelect={() => selectStaff(m)} />
              ))}
            </div>
          : <EmptyState message="No team members available." />
      )}
    </div>
  );
}

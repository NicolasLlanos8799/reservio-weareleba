'use client';
import { Suspense, useState } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DataTable, StatusBadge, SearchInput, Column } from '@/components/dashboard/data-table';
import { SidePanel, ActionButton, FormField, inputCls } from '@/components/dashboard/side-panel';
import { useBookings, useCancelBooking, useRescheduleBooking } from '@/lib/api/hooks';
import type { Booking } from '@/lib/api/client';

// ─── Status filter tabs ───────────────────────────────────────────────────────

const STATUS_TABS = ['ALL', 'CONFIRMED', 'PENDING_PAYMENT', 'COMPLETED', 'CANCELLED'] as const;

function StatusTabs({ active, onChange }: { active: string; onChange: (s: string) => void }) {
  return (
    <div className="flex gap-1 bg-surface-muted rounded-lg p-1 w-fit" role="tablist">
      {STATUS_TABS.map(s => (
        <button key={s} role="tab" aria-selected={active === s} onClick={() => onChange(s)}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all focus-visible:ring-2 focus-visible:ring-brand-500 ${
            active === s ? 'bg-surface text-text-primary shadow-card' : 'text-text-secondary hover:text-text-primary'
          }`}>
          {s === 'ALL' ? 'All' : s.replace('_', ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}
        </button>
      ))}
    </div>
  );
}

// ─── Reschedule form ──────────────────────────────────────────────────────────

const rescheduleSchema = z.object({ newStartAt: z.string().min(1, 'Required') });

function RescheduleForm({ bookingId, tenantId, onSuccess }: {
  bookingId: string; tenantId: string; onSuccess: () => void;
}) {
  const reschedule = useRescheduleBooking(tenantId);
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(rescheduleSchema),
  });
  return (
    <form onSubmit={handleSubmit(async ({ newStartAt }) => {
      await reschedule.mutateAsync({ id: bookingId, newStartAt: new Date(newStartAt).toISOString() });
      onSuccess();
    })} className="space-y-3">
      <FormField label="New date & time" error={errors.newStartAt?.message}>
        <input type="datetime-local" {...register('newStartAt')} className={inputCls(errors.newStartAt?.message)} />
      </FormField>
      <ActionButton type="submit" label="Reschedule" loadingLabel="Rescheduling"
        isLoading={reschedule.isPending} className="w-full justify-center" />
    </form>
  );
}

// ─── Booking detail panel ─────────────────────────────────────────────────────

function BookingPanel({ booking, tenantId, onClose }: {
  booking: Booking & any; tenantId: string; onClose: () => void;
}) {
  const cancel = useCancelBooking(tenantId);
  const [showReschedule, setShowReschedule] = useState(false);
  const canAct = ['CONFIRMED', 'PENDING_PAYMENT'].includes(booking.status);

  const fmt = (d: string) => new Intl.DateTimeFormat('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit',
  }).format(new Date(d));

  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-1">
        <p className="text-text-muted text-xs uppercase font-semibold tracking-wide">Status</p>
        <StatusBadge status={booking.status} />
      </div>
      {[
        ['Customer',  `${booking.customer?.firstName} ${booking.customer?.lastName}`],
        ['Email',     booking.customer?.email],
        ['Service',   booking.services?.[0]?.name],
        ['Staff',     `${booking.staff?.firstName} ${booking.staff?.lastName}`],
        ['Date',      fmt(booking.serviceStartAt)],
        ['Amount',    `${Number(booking.totalAmount).toLocaleString('en-US', { style: 'currency', currency: booking.currency })}`],
        ['Booking #', booking.id.slice(-8).toUpperCase()],
      ].map(([label, value]) => value && (
        <div key={label as string}>
          <p className="text-text-muted text-xs font-medium">{label}</p>
          <p className="text-text-primary mt-0.5">{value}</p>
        </div>
      ))}

      {canAct && !showReschedule && (
        <div className="flex gap-2 pt-2">
          <ActionButton variant="ghost" label="Reschedule" onClick={() => setShowReschedule(true)} />
          <ActionButton variant="danger" label="Cancel booking" loadingLabel="Cancelling"
            isLoading={cancel.isPending}
            onClick={async () => { await cancel.mutateAsync({ id: booking.id }); onClose(); }} />
        </div>
      )}
      {showReschedule && (
        <div className="pt-2 border-t border-border">
          <p className="text-sm font-medium text-text-primary mb-3">Reschedule to</p>
          <RescheduleForm bookingId={booking.id} tenantId={tenantId} onSuccess={onClose} />
          <button onClick={() => setShowReschedule(false)} className="mt-2 text-xs text-text-muted hover:text-text-primary">
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Bookings page ────────────────────────────────────────────────────────────

const TENANT_ID = process.env.NEXT_PUBLIC_TENANT_ID!; // set from session in production

const COLUMNS: Column<Booking & any>[] = [
  { key: 'customer',  label: 'Customer',
    render: r => <span className="font-medium text-text-primary">{r.customer?.firstName} {r.customer?.lastName}</span> },
  { key: 'service',   label: 'Service',   render: r => r.services?.[0]?.name ?? '—' },
  { key: 'staff',     label: 'Staff',     render: r => r.staff ? `${r.staff.firstName} ${r.staff.lastName}` : '—' },
  { key: 'startAt',   label: 'Date',      render: r => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(r.serviceStartAt)) },
  { key: 'status',    label: 'Status',    render: r => <StatusBadge status={r.status} /> },
  { key: 'amount',    label: 'Amount',    className: 'text-right',
    render: r => <span className="font-medium">{Number(r.totalAmount).toLocaleString('en-US', { style: 'currency', currency: r.currency })}</span> },
];

function BookingsContent() {
  const router   = useRouter();
  const pathname = usePathname();
  const params   = useSearchParams();
  const status   = params.get('status') ?? 'ALL';
  const search   = params.get('q') ?? '';

  const [selected, setSelected] = useState<(Booking & any) | null>(null);

  const { data, isLoading, isError } = useBookings(TENANT_ID, {
    ...(status !== 'ALL' ? { status } : {}),
    ...(search          ? { q: search } : {}),
  });

  function setParam(key: string, value: string) {
    const p = new URLSearchParams(params.toString());
    value ? p.set(key, value) : p.delete(key);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  }

  return (
    <>
      <div className="space-y-4">
        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <h1 className="text-xl font-bold text-text-primary">Bookings</h1>
          <div className="sm:ml-auto flex items-center gap-2 flex-wrap">
            <div className="w-60"><SearchInput value={search} onChange={q => setParam('q', q)} placeholder="Search customer…" /></div>
          </div>
        </div>

        <StatusTabs active={status} onChange={s => setParam('status', s === 'ALL' ? '' : s)} />

        <DataTable
          columns={COLUMNS}
          data={data?.data ?? []}
          isLoading={isLoading}
          isError={isError}
          onRowClick={setSelected}
          emptyMessage="No bookings match your filters."
          skeletonRows={8}
        />
      </div>

      <SidePanel
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Booking details"
      >
        {selected && <BookingPanel booking={selected} tenantId={TENANT_ID} onClose={() => setSelected(null)} />}
      </SidePanel>
    </>
  );
}

export default function BookingsPage() {
  return <Suspense><BookingsContent /></Suspense>;
}

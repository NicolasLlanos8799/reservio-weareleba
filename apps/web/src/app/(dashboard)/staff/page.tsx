'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DataTable, Column } from '@/components/dashboard/data-table';
import { SidePanel, ActionButton, FormField, inputCls } from '@/components/dashboard/side-panel';
import { api } from '@/lib/api/client';
import { qk } from '@/lib/api/hooks';
import { cn } from '@/lib/utils';

const TENANT_ID = process.env.NEXT_PUBLIC_TENANT_ID!;

const DAYS = ['MON','TUE','WED','THU','FRI','SAT','SUN'] as const;
const DAY_LABELS: Record<string, string> = { MON:'Mon',TUE:'Tue',WED:'Wed',THU:'Thu',FRI:'Fri',SAT:'Sat',SUN:'Sun' };

interface WorkingHours { id?: string; dayOfWeek: string; openMin: number; closeMin: number; isActive: boolean }
interface StaffMember  { id: string; firstName: string; lastName: string; phone?: string; color?: string; isActive: boolean }

// ─── Helpers ──────────────────────────────────────────────────────────────────

function minToTime(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}
function timeToMin(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

// ─── Working hours editor ─────────────────────────────────────────────────────

function WorkingHoursEditor({ staffId }: { staffId: string }) {
  const qc = useQueryClient();
  const { data: hours = [], isLoading } = useQuery<WorkingHours[]>({
    queryKey: ['working-hours', staffId],
    queryFn:  () => api.get(`/api/v1/staff/${staffId}/working-hours`),
  });

  const save = useMutation({
    mutationFn: (rows: WorkingHours[]) =>
      api.patch(`/api/v1/staff/${staffId}/working-hours`, { hours: rows }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['working-hours', staffId] }),
  });

  const [local, setLocal] = useState<WorkingHours[]>(() =>
    DAYS.map(day => hours.find(h => h.dayOfWeek === day) ?? { dayOfWeek: day, openMin: 540, closeMin: 1080, isActive: false }),
  );

  function updateDay(day: string, patch: Partial<WorkingHours>) {
    setLocal(prev => prev.map(h => h.dayOfWeek === day ? { ...h, ...patch } : h));
  }

  if (isLoading) return <div className="animate-pulse h-48 bg-surface-elevated rounded-xl" />;

  return (
    <div className="space-y-1">
      {DAYS.map(day => {
        const row = local.find(h => h.dayOfWeek === day)!;
        return (
          <div key={day} className={cn('flex items-center gap-3 py-2 px-3 rounded-lg transition-colors',
            row.isActive ? 'bg-surface' : 'opacity-50')}>
            <button onClick={() => updateDay(day, { isActive: !row.isActive })}
              className={cn('w-8 h-4 rounded-full transition-colors relative shrink-0',
                row.isActive ? 'bg-brand-500' : 'bg-border')}>
              <span className={cn('absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform',
                row.isActive ? 'left-4' : 'left-0.5')} />
            </button>
            <span className="w-8 text-xs font-medium text-text-secondary shrink-0">{DAY_LABELS[day]}</span>
            <div className="flex items-center gap-1.5 flex-1">
              <input type="time" disabled={!row.isActive} value={minToTime(row.openMin)}
                onChange={e => updateDay(day, { openMin: timeToMin(e.target.value) })}
                className={cn(inputCls(), 'text-xs py-1 px-2 w-24')} />
              <span className="text-text-muted text-xs">–</span>
              <input type="time" disabled={!row.isActive} value={minToTime(row.closeMin)}
                onChange={e => updateDay(day, { closeMin: timeToMin(e.target.value) })}
                className={cn(inputCls(), 'text-xs py-1 px-2 w-24')} />
            </div>
          </div>
        );
      })}
      <ActionButton label="Save hours" loadingLabel="Saving" isLoading={save.isPending}
        onClick={() => save.mutate(local)} className="mt-3 w-full justify-center" />
    </div>
  );
}

// ─── Staff detail panel ───────────────────────────────────────────────────────

function StaffPanel({ staff, onClose }: { staff: StaffMember; onClose: () => void }) {
  return (
    <div className="space-y-6">
      {/* Contact */}
      <div>
        <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-3">Contact</h3>
        <div className="space-y-1 text-sm">
          <p><span className="text-text-muted w-16 inline-block">Name</span> {staff.firstName} {staff.lastName}</p>
          {staff.phone && <p><span className="text-text-muted w-16 inline-block">Phone</span> {staff.phone}</p>}
          <div className="flex items-center gap-2">
            <span className="text-text-muted w-16">Status</span>
            <span className={cn('text-xs font-medium px-2 py-0.5 rounded-full border',
              staff.isActive
                ? 'bg-status-success-bg text-status-success-text border-status-success-border'
                : 'bg-surface-elevated text-text-secondary border-border')}>
              {staff.isActive ? 'Active' : 'Inactive'}
            </span>
          </div>
        </div>
      </div>

      {/* Working hours */}
      <div>
        <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-3">Working hours</h3>
        <WorkingHoursEditor staffId={staff.id} />
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

const COLUMNS: Column<StaffMember>[] = [
  { key: 'name',     label: 'Staff member',
    render: s => (
      <div className="flex items-center gap-2.5">
        <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold text-white shrink-0"
          style={{ backgroundColor: s.color ?? '#0ea5e9' }}>
          {s.firstName[0]}{s.lastName[0]}
        </span>
        <span className="font-medium">{s.firstName} {s.lastName}</span>
      </div>
    ),
  },
  { key: 'phone',    label: 'Phone',  render: s => s.phone ?? '—' },
  { key: 'isActive', label: 'Status', render: s => (
    <span className={cn('text-xs font-medium px-2 py-0.5 rounded-full border',
      s.isActive
        ? 'bg-status-success-bg text-status-success-text border-status-success-border'
        : 'bg-surface-elevated text-text-secondary border-border')}>
      {s.isActive ? 'Active' : 'Inactive'}
    </span>
  )},
];

export default function StaffPage() {
  const [selected, setSelected] = useState<StaffMember | null>(null);

  const { data = [], isLoading, isError } = useQuery<StaffMember[]>({
    queryKey: qk.staff(TENANT_ID),
    queryFn:  () => api.get('/api/v1/staff'),
    staleTime: 60_000,
  });

  return (
    <>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-text-primary">Staff</h1>
          <ActionButton label="+ Add staff member" onClick={() => {}} />
        </div>

        <DataTable columns={COLUMNS} data={data} isLoading={isLoading} isError={isError}
          onRowClick={setSelected} emptyMessage="No staff members yet." />
      </div>

      <SidePanel open={!!selected} onClose={() => setSelected(null)}
        title={selected ? `${selected.firstName} ${selected.lastName}` : ''} width="md">
        {selected && <StaffPanel staff={selected} onClose={() => setSelected(null)} />}
      </SidePanel>
    </>
  );
}

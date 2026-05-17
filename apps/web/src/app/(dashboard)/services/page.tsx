'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DataTable, Column, EmptyState } from '@/components/dashboard/data-table';
import { SidePanel, ActionButton, FormField, inputCls } from '@/components/dashboard/side-panel';
import { api } from '@/lib/api/client';
import { qk } from '@/lib/api/hooks';
import { cn } from '@/lib/utils';

const TENANT_ID = process.env.NEXT_PUBLIC_TENANT_ID!;

// ─── Types ────────────────────────────────────────────────────────────────────

interface Service {
  id: string; name: string; description?: string;
  durationMin: number; bufferBefore: number; bufferAfter: number;
  price: string; currency: string; isActive: boolean; displayOrder: number;
}

// ─── Schema ───────────────────────────────────────────────────────────────────

const serviceSchema = z.object({
  name:         z.string().min(1, 'Required'),
  description:  z.string().optional(),
  durationMin:  z.coerce.number().int().min(5, 'Min 5 min'),
  bufferBefore: z.coerce.number().int().min(0).default(0),
  bufferAfter:  z.coerce.number().int().min(0).default(0),
  price:        z.coerce.number().min(0, 'Required'),
  currency:     z.string().default('USD'),
});
type ServiceForm = z.infer<typeof serviceSchema>;

// ─── Service form ─────────────────────────────────────────────────────────────

function ServiceFormPanel({ service, onClose }: { service?: Service; onClose: () => void }) {
  const qc = useQueryClient();
  const isEditing = !!service;

  const { register, handleSubmit, formState: { errors } } = useForm<ServiceForm>({
    resolver: zodResolver(serviceSchema),
    defaultValues: service ? {
      name: service.name, description: service.description ?? '',
      durationMin: service.durationMin, bufferBefore: service.bufferBefore,
      bufferAfter: service.bufferAfter, price: Number(service.price), currency: service.currency,
    } : { bufferBefore: 0, bufferAfter: 0, currency: 'USD' },
  });

  const mutation = useMutation({
    mutationFn: (data: ServiceForm) => isEditing
      ? api.patch(`/api/v1/services/${service!.id}`, data)
      : api.post('/api/v1/services', data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: qk.services(TENANT_ID) }); onClose(); },
  });

  const numInput = (field: keyof ServiceForm, placeholder: string, err?: string) => (
    <input type="number" min="0" placeholder={placeholder}
      {...register(field)} className={inputCls(err)} />
  );

  return (
    <form onSubmit={handleSubmit(d => mutation.mutate(d))} className="space-y-4">
      <FormField label="Service name" error={errors.name?.message}>
        <input {...register('name')} placeholder="e.g. Haircut & Blowdry" className={inputCls(errors.name?.message)} />
      </FormField>
      <FormField label="Description" optional>
        <textarea {...register('description')} rows={2} placeholder="Short description…"
          className={cn(inputCls(), 'resize-none')} />
      </FormField>
      <div className="grid grid-cols-3 gap-3">
        <FormField label="Duration (min)" error={errors.durationMin?.message}>
          {numInput('durationMin', '30', errors.durationMin?.message)}
        </FormField>
        <FormField label="Buffer before" error={errors.bufferBefore?.message}>
          {numInput('bufferBefore', '0', errors.bufferBefore?.message)}
        </FormField>
        <FormField label="Buffer after" error={errors.bufferAfter?.message}>
          {numInput('bufferAfter', '0', errors.bufferAfter?.message)}
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Price" error={errors.price?.message}>
          {numInput('price', '0.00', errors.price?.message)}
        </FormField>
        <FormField label="Currency">
          <select {...register('currency')} className={inputCls()}>
            {['USD','EUR','GBP','ARS'].map(c => <option key={c}>{c}</option>)}
          </select>
        </FormField>
      </div>

      {mutation.isError && (
        <p className="text-xs text-status-error-text">Failed to save. Please try again.</p>
      )}
      <ActionButton type="submit" label={isEditing ? 'Save changes' : 'Create service'}
        loadingLabel="Saving" isLoading={mutation.isPending} className="w-full justify-center" />
    </form>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ServicesPage() {
  const qc = useQueryClient();
  const [panelService, setPanelService] = useState<Service | 'new' | null>(null);

  const { data = [], isLoading, isError } = useQuery<Service[]>({
    queryKey: qk.services(TENANT_ID),
    queryFn:  () => api.get('/api/v1/services'),
    staleTime: 60_000,
  });

  // Optimistic active toggle
  const toggleActive = useMutation({
    mutationFn: (s: Service) => api.patch(`/api/v1/services/${s.id}`, { isActive: !s.isActive }),
    onMutate: async (s) => {
      await qc.cancelQueries({ queryKey: qk.services(TENANT_ID) });
      const prev = qc.getQueryData<Service[]>(qk.services(TENANT_ID));
      qc.setQueryData(qk.services(TENANT_ID), (old: Service[] = []) =>
        old.map(item => item.id === s.id ? { ...item, isActive: !s.isActive } : item));
      return { prev };
    },
    onError: (_e, _s, ctx) => qc.setQueryData(qk.services(TENANT_ID), ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.services(TENANT_ID) }),
  });

  const COLUMNS: Column<Service>[] = [
    { key: 'name',        label: 'Service',  render: s => <span className="font-medium">{s.name}</span> },
    { key: 'durationMin', label: 'Duration', render: s => `${s.durationMin} min` },
    { key: 'buffers',     label: 'Buffers',  render: s => s.bufferBefore || s.bufferAfter ? `${s.bufferBefore}/${s.bufferAfter} min` : '—' },
    { key: 'price',       label: 'Price',    render: s => Number(s.price).toLocaleString('en-US', { style: 'currency', currency: s.currency }) },
    { key: 'isActive',    label: 'Active',
      render: s => (
        <button onClick={e => { e.stopPropagation(); toggleActive.mutate(s); }}
          aria-checked={s.isActive} role="switch"
          className={cn('relative inline-flex h-5 w-9 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-brand-500',
            s.isActive ? 'bg-brand-500' : 'bg-border')}>
          <span className={cn('block h-4 w-4 rounded-full bg-white shadow transition-transform m-0.5',
            s.isActive ? 'translate-x-4' : 'translate-x-0')} />
        </button>
      ),
    },
  ];

  return (
    <>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-text-primary">Services</h1>
          <ActionButton label="+ New service" onClick={() => setPanelService('new')} />
        </div>

        <DataTable columns={COLUMNS} data={data} isLoading={isLoading} isError={isError}
          onRowClick={s => setPanelService(s)}
          emptyMessage="No services yet."
          emptyAction={<ActionButton label="Create your first service" onClick={() => setPanelService('new')} />}
        />
      </div>

      <SidePanel open={!!panelService} onClose={() => setPanelService(null)}
        title={panelService === 'new' ? 'New service' : 'Edit service'}>
        {panelService && (
          <ServiceFormPanel
            service={panelService !== 'new' ? panelService : undefined}
            onClose={() => setPanelService(null)}
          />
        )}
      </SidePanel>
    </>
  );
}

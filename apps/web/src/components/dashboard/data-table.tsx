'use client';
import { cn } from '@/lib/utils';
import { type ReactNode, useId } from 'react';

// ─── Status badge ─────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<string, string> = {
  CONFIRMED:       'bg-status-success-bg       text-status-success-text       border-status-success-border',
  PENDING_PAYMENT: 'bg-status-warning-bg       text-status-warning-text       border-status-warning-border',
  COMPLETED:       'bg-status-info-bg          text-status-info-text          border-status-info-border',
  CANCELLED:       'bg-status-error-bg         text-status-error-text         border-status-error-border',
  NO_SHOW:         'bg-surface-elevated        text-text-secondary             border-border',
  PENDING:         'bg-status-warning-bg       text-status-warning-text       border-status-warning-border',
  CAPTURED:        'bg-status-success-bg       text-status-success-text       border-status-success-border',
  FAILED:          'bg-status-error-bg         text-status-error-text         border-status-error-border',
};

export function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status] ?? 'bg-surface-elevated text-text-secondary border-border';
  const label = status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap', style)}>
      {label}
    </span>
  );
}

// ─── Column definition ────────────────────────────────────────────────────────

export interface Column<T> {
  key:        string;
  label:      string;
  className?: string;
  render?:    (row: T, index: number) => ReactNode;
}

// ─── Table skeletons ──────────────────────────────────────────────────────────

function SkeletonRow({ cols }: { cols: number }) {
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-3.5 rounded bg-surface-elevated animate-pulse" style={{ width: `${55 + (i * 17) % 40}%` }} />
        </td>
      ))}
    </tr>
  );
}

// ─── Empty / error states ─────────────────────────────────────────────────────

export function EmptyState({ message = 'No results found.', action }: { message?: string; action?: ReactNode }) {
  return (
    <div className="py-16 text-center">
      <p className="text-sm text-text-muted">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ─── Search input ─────────────────────────────────────────────────────────────

export function SearchInput({ value, onChange, placeholder = 'Search…' }: {
  value:       string;
  onChange:    (v: string) => void;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted text-sm" aria-hidden>⌕</span>
      <input id={id} type="search" value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-8 pr-3 py-2 rounded-lg border border-border bg-surface text-sm
                   placeholder:text-text-muted focus:outline-none focus:border-brand-500
                   focus:ring-3 focus:ring-brand-500/20 transition-all" />
    </div>
  );
}

// ─── DataTable ────────────────────────────────────────────────────────────────

interface DataTableProps<T extends { id: string }> {
  columns:       Column<T>[];
  data:          T[];
  isLoading?:    boolean;
  isError?:      boolean;
  emptyMessage?: string;
  emptyAction?:  ReactNode;
  onRowClick?:   (row: T) => void;
  skeletonRows?: number;
}

export function DataTable<T extends { id: string }>({
  columns, data, isLoading, isError, emptyMessage, emptyAction, onRowClick, skeletonRows = 6,
}: DataTableProps<T>) {
  return (
    <div className="rounded-xl border border-border overflow-hidden bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-muted">
              {columns.map(col => (
                <th key={col.key}
                  className={cn('px-4 py-3 text-left text-xs font-semibold text-text-secondary uppercase tracking-wider whitespace-nowrap', col.className)}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading && Array.from({ length: skeletonRows }).map((_, i) => (
              <SkeletonRow key={i} cols={columns.length} />
            ))}
            {!isLoading && isError && (
              <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-sm text-status-error-text">
                Failed to load. Please refresh.
              </td></tr>
            )}
            {!isLoading && !isError && data.length === 0 && (
              <tr><td colSpan={columns.length}>
                <EmptyState message={emptyMessage} action={emptyAction} />
              </td></tr>
            )}
            {!isLoading && !isError && data.map((row, i) => (
              <tr key={row.id}
                onClick={() => onRowClick?.(row)}
                className={cn('transition-colors', onRowClick && 'cursor-pointer hover:bg-surface-muted')}>
                {columns.map(col => (
                  <td key={col.key} className={cn('px-4 py-3 text-text-primary whitespace-nowrap', col.className)}>
                    {col.render ? col.render(row, i) : (row as any)[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

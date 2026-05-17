'use client';
import { type ReactNode, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

// ─── Side panel (right-anchored sheet) ───────────────────────────────────────
// Used across bookings, staff, services — no library dependency.

interface SidePanelProps {
  open:     boolean;
  onClose:  () => void;
  title:    string;
  children: ReactNode;
  width?:   'sm' | 'md' | 'lg';
  footer?:  ReactNode;
}

const WIDTH = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg' };

export function SidePanel({ open, onClose, title, children, width = 'md', footer }: SidePanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  // Trap focus on open
  useEffect(() => {
    if (open) panelRef.current?.focus();
  }, [open]);

  return (
    <>
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          'fixed inset-0 z-40 bg-black/20 backdrop-blur-sm transition-opacity duration-200',
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        )}
      />

      {/* Panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          'fixed right-0 top-0 z-50 h-full w-full bg-surface shadow-modal flex flex-col',
          'transform transition-transform duration-250 ease-smooth focus:outline-none',
          WIDTH[width],
          open ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
          <h2 className="text-base font-semibold text-text-primary">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close panel"
            className="text-text-muted hover:text-text-primary transition-colors p-1 rounded focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">{children}</div>

        {/* Footer — sticky action area */}
        {footer && (
          <div className="px-6 py-4 border-t border-border bg-surface shrink-0">{footer}</div>
        )}
      </div>
    </>
  );
}

// ─── Mutation feedback button ─────────────────────────────────────────────────

interface ActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isLoading?: boolean;
  variant?:   'primary' | 'danger' | 'ghost';
  label:      string;
  loadingLabel?: string;
}

export function ActionButton({ isLoading, variant = 'primary', label, loadingLabel, className, disabled, ...rest }: ActionButtonProps) {
  const base = 'inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 disabled:opacity-60 disabled:cursor-not-allowed active:scale-[0.98]';
  const variants = {
    primary: 'bg-brand-500 text-white hover:bg-brand-600',
    danger:  'bg-status-error-bg text-status-error-text border border-status-error-border hover:bg-red-100',
    ghost:   'border border-border text-text-primary hover:bg-surface-muted',
  };

  return (
    <button disabled={isLoading || disabled} className={cn(base, variants[variant], className)} {...rest}>
      {isLoading ? (loadingLabel ?? `${label}…`) : label}
    </button>
  );
}

// ─── Field wrapper ────────────────────────────────────────────────────────────

export function FormField({ label, error, children, optional }: {
  label: string; error?: string; children: ReactNode; optional?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1">
        <label className="text-sm font-medium text-text-primary">{label}</label>
        {optional && <span className="text-xs text-text-muted">(optional)</span>}
      </div>
      {children}
      {error && <p className="text-xs text-status-error-text">{error}</p>}
    </div>
  );
}

export const inputCls = (err?: string) =>
  cn('w-full rounded-lg border px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted',
    'focus:outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-500/20 transition-all bg-surface',
    err ? 'border-status-error-border' : 'border-border');

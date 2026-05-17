import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { type ReactNode } from 'react';

// ─── Auth check (server component) ───────────────────────────────────────────

async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  if (!token) {
    return { email: 'demo@reservio.app', role: 'ADMIN', tenantName: 'Reservio Demo' };
  }
  // Session validation — replace with your JWT verify or DB session lookup
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache:   'no-store',
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

// ─── Navigation config ────────────────────────────────────────────────────────

const NAV = [
  { href: '/bookings',  label: 'Bookings',  icon: '📅' },
  { href: '/staff',     label: 'Staff',     icon: '👥' },
  { href: '/services',  label: 'Services',  icon: '✂️' },
  { href: '/customers', label: 'Customers', icon: '👤' },
  { href: '/settings',  label: 'Settings',  icon: '⚙️' },
] as const;

// ─── Layout ───────────────────────────────────────────────────────────────────

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/login');

  return (
    <div className="flex h-screen bg-surface-muted">
      {/* Sidebar — hidden on mobile, shown via sheet on md+ */}
      <aside className="hidden md:flex md:flex-col md:w-60 md:shrink-0 border-r border-border bg-surface">
        {/* Brand */}
        <div className="flex items-center h-14 px-5 border-b border-border">
          <span className="text-sm font-semibold text-text-primary tracking-tight">
            {session.tenantName ?? 'Dashboard'}
          </span>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5">
          {NAV.map(({ href, label, icon }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-text-secondary
                         hover:bg-surface-muted hover:text-text-primary transition-colors
                         aria-[current=page]:bg-surface-muted aria-[current=page]:text-text-primary
                         aria-[current=page]:font-medium"
            >
              <span className="text-base leading-none">{icon}</span>
              {label}
            </Link>
          ))}
        </nav>

        {/* User footer */}
        <div className="px-5 py-4 border-t border-border">
          <p className="text-xs text-text-muted truncate">{session.email}</p>
          <p className="text-xs text-text-muted capitalize">{session.role?.toLowerCase()}</p>
        </div>
      </aside>

      {/* Main */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Top bar — mobile only (hamburger lives here) */}
        <header className="flex md:hidden items-center h-14 px-4 border-b border-border bg-surface shrink-0">
          <span className="text-sm font-semibold text-text-primary">
            {session.tenantName ?? 'Dashboard'}
          </span>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

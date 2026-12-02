'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ClipboardList,
  LayoutDashboard,
  Loader2,
  LogOut,
  PlusCircle,
  ScrollText,
  ShieldCheck,
} from 'lucide-react';
import { USER_ROLE_LABELS, type Permission } from '@coverpin/shared';
import { useAuth, useCan } from '@/features/auth/auth-provider';
import { cn } from '@/lib/utils';

const NAV: Array<{
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact: boolean;
  permission?: Permission;
}> = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { href: '/projects', label: 'Store projects', icon: ClipboardList, exact: false },
  {
    href: '/projects/new',
    label: 'New project',
    icon: PlusCircle,
    exact: true,
    permission: 'project:create',
  },
  { href: '/rules', label: 'Permit rules', icon: ScrollText, exact: true },
];

const PUBLIC_ROUTES = ['/login'];

function isActive(pathname: string, href: string, exact: boolean) {
  if (exact) return pathname === href;
  return pathname.startsWith(href) && pathname !== '/projects/new';
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { status, user, logout } = useAuth();
  const canCreate = useCan('project:create');
  const isPublic = PUBLIC_ROUTES.includes(pathname);

  // Route guard: unauthenticated users go to /login (and come back afterwards).
  useEffect(() => {
    if (status === 'anonymous' && !isPublic)
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    // Signed-in users on /login are redirected by the login page itself (honours ?next=).
  }, [status, isPublic, pathname, router]);

  if (isPublic) return <>{children}</>;
  if (status !== 'authenticated' || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center" aria-busy="true">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading" />
      </div>
    );
  }

  const nav = NAV.filter((n) => !n.permission || (n.permission === 'project:create' && canCreate));
  const initials = user.fullName
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto bg-brand-dark text-white lg:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight">CoverPin</p>
            <p className="text-[11px] leading-tight text-white/60">License Management</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3" aria-label="Main">
          {nav.map(({ href, label, icon: Icon, exact }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                isActive(pathname, href, exact)
                  ? 'bg-white/10 font-medium text-white'
                  : 'text-white/70 hover:bg-white/5 hover:text-white',
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="mx-3 mb-3 rounded-md bg-white/5 p-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-light text-xs font-semibold text-brand-dark">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{user.fullName}</p>
              <p className="truncate text-[11px] text-white/60">{USER_ROLE_LABELS[user.role]}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-white/15 px-2 py-1.5 text-xs text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
        <p className="px-5 pb-4 text-[11px] leading-snug text-white/50">
          Internal operations tool. Permit rules are illustrative sample data, not legal advice.
        </p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 overflow-x-auto border-b bg-brand-dark px-4 py-3 text-white lg:hidden">
          <ShieldCheck className="h-5 w-5 shrink-0" />
          <span className="mr-3 text-sm font-semibold">CoverPin</span>
          {nav.map(({ href, label, exact }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                'whitespace-nowrap rounded px-2 py-1 text-xs',
                isActive(pathname, href, exact) ? 'bg-white/15' : 'text-white/70',
              )}
            >
              {label}
            </Link>
          ))}
          <button
            type="button"
            onClick={logout}
            className="ml-auto flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs text-white/80"
            aria-label="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" /> {initials}
          </button>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

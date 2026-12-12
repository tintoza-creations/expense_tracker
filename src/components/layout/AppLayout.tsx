import { NavLink, Outlet } from 'react-router-dom';
import {
  ArrowLeftRight,
  CheckSquare,
  HandCoins,
  LayoutDashboard,
  LogOut,
  PiggyBank,
  Settings,
  Wallet,
} from 'lucide-react';
import { OfflineBanner } from '@/components/common/StateViews';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { cn } from '@/lib/utils';

const navItems = [
  { to: '/', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { to: '/monthly-plan', label: 'Monthly Plan', shortLabel: 'Plan', icon: CheckSquare },
  { to: '/transactions', label: 'Transactions', shortLabel: 'History', icon: ArrowLeftRight },
  { to: '/savings', label: 'Savings', shortLabel: 'Savings', icon: PiggyBank },
  { to: '/lending', label: 'Money Given', shortLabel: 'Given', icon: HandCoins },
  { to: '/settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export function AppLayout() {
  const { user, signOut } = useAuth();
  const isOnline = useOnlineStatus();

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-border bg-white/95 backdrop-blur">
        <div className="flex items-center gap-3 px-6 py-5 border-b border-border">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 via-fuchsia-600 to-pink-600 text-white shadow-md shadow-fuchsia-500/25">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-foreground">My Expense Tracker</p>
            <p className="text-[11px] font-medium text-primary">Personal Finance</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
                    isActive
                      ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-sm shadow-fuchsia-500/25'
                      : 'text-muted-foreground hover:bg-secondary/70 hover:text-secondary-foreground'
                  )
                }
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-border p-4 space-y-3">
          <div className="rounded-xl bg-fuchsia-50/80 px-3 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
              Signed in
            </p>
            <p className="truncate text-xs font-medium text-foreground mt-0.5">
              {user?.email ?? 'User'}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start text-muted-foreground hover:text-destructive"
            onClick={() => signOut()}
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-screen">
        {!isOnline && <OfflineBanner />}

        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-white/90 px-4 py-3 backdrop-blur md:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-fuchsia-500 to-pink-600 text-white">
              <Wallet className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold tracking-tight">Expenses</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => signOut()}
            className="text-muted-foreground"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
            <span className="text-xs">Sign out</span>
          </Button>
        </header>

        <main className="flex-1 px-4 py-5 pb-24 sm:px-6 lg:px-8 md:pb-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-border bg-white/95 backdrop-blur md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="grid grid-cols-6">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center justify-center gap-1 py-2 text-[10px] font-medium transition-colors',
                    isActive ? 'text-primary' : 'text-muted-foreground'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <div
                      className={cn(
                        'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
                        isActive ? 'bg-secondary text-primary' : ''
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <span>{item.shortLabel}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

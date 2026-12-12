import { Navigate, Outlet, createBrowserRouter } from 'react-router-dom';
import { LoadingState } from '@/components/common/StateViews';
import { AppLayout } from '@/components/layout/AppLayout';
import { AuthPage } from '@/features/auth/AuthPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { LendingPage } from '@/features/lending/LendingPage';
import { MonthlyPlanPage } from '@/features/monthly-plan/MonthlyPlanPage';
import { SavingsPage } from '@/features/savings/SavingsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { TransactionsPage } from '@/features/transactions/TransactionsPage';
import { useAuth } from '@/hooks/useAuth';

function ProtectedRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingState message="Checking authentication..." />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return <Outlet />;
}

function PublicOnlyRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingState message="Checking session..." />
      </div>
    );
  }
  if (user) {
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}

export const router = createBrowserRouter([
  {
    element: <PublicOnlyRoute />,
    children: [
      {
        path: '/auth',
        element: <AuthPage />,
      },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/monthly-plan', element: <MonthlyPlanPage /> },
          { path: '/transactions', element: <TransactionsPage /> },
          { path: '/savings', element: <SavingsPage /> },
          { path: '/lending', element: <LendingPage /> },
          { path: '/settings', element: <SettingsPage /> },
        ],
      },
    ],
  },
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]);

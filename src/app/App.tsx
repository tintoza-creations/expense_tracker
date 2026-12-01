import { RouterProvider } from 'react-router-dom';
import { AppProviders } from '@/app/providers';
import { router } from '@/app/router';
import { SetupRequiredScreen } from '@/components/common/StateViews';
import { isSupabaseConfigured } from '@/lib/supabase';

export function App() {
  if (!isSupabaseConfigured) {
    return <SetupRequiredScreen />;
  }

  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
}

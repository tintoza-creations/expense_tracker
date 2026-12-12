import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  IndianRupee,
  ListTodo,
  LogOut,
  Repeat,
  ShieldCheck,
  Tags,
  UserCog,
} from 'lucide-react';
import { FeedbackBanner } from '@/components/common/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CategoriesSettingsTab } from '@/features/categories/CategoriesSettingsTab';
import { IncomeSettingsTab } from '@/features/income/IncomeSettingsTab';
import { RecurringExpensesTab } from '@/features/recurring-expenses/RecurringExpensesTab';
import { TodoSettingsTab } from '@/features/settings/TodoSettingsTab';
import { useAuth } from '@/hooks/useAuth';
import { useFinanceMutations, useProfileQuery } from '@/hooks/useFinanceData';

type SettingsSectionId = 'recurring' | 'income' | 'categories' | 'todo' | 'account';

interface SettingsSectionCard {
  id: SettingsSectionId;
  title: string;
  description: string;
  icon: typeof Repeat;
}

const SETTINGS_SECTIONS: SettingsSectionCard[] = [
  {
    id: 'recurring',
    title: 'Recurring Expenses',
    description: 'Monthly templates & due days',
    icon: Repeat,
  },
  {
    id: 'income',
    title: 'Salary & Income',
    description: 'Income sources & monthly credits',
    icon: IndianRupee,
  },
  {
    id: 'categories',
    title: 'Categories',
    description: 'Expense tags & colors',
    icon: Tags,
  },
  {
    id: 'todo',
    title: 'To Do',
    description: 'Tasks & quick expense logging',
    icon: ListTodo,
  },
  {
    id: 'account',
    title: 'Account',
    description: 'Profile, currency & sign out',
    icon: UserCog,
  },
];

function isValidSection(value: string | null): value is SettingsSectionId {
  return SETTINGS_SECTIONS.some((s) => s.id === value);
}

export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawSection = searchParams.get('section');
  const activeSection = isValidSection(rawSection) ? rawSection : null;

  const { user, signOut } = useAuth();
  const profileQuery = useProfileQuery();
  const { updateProfile } = useFinanceMutations();
  const [fullName, setFullName] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (profileQuery.data?.full_name) {
      setFullName(profileQuery.data.full_name);
    }
  }, [profileQuery.data?.full_name]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      await updateProfile.mutateAsync({ full_name: fullName.trim() || null });
      setBanner({ type: 'success', message: 'Profile updated.' });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update profile',
      });
    }
  };

  const openSection = (id: SettingsSectionId) => {
    setSearchParams({ section: id });
  };

  const goBack = () => {
    setSearchParams({});
  };

  const activeMeta = SETTINGS_SECTIONS.find((s) => s.id === activeSection) ?? null;

  return (
    <div className="space-y-6">
      {!activeSection ? (
        <>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
            <p className="text-sm text-muted-foreground">
              Choose a section to manage templates, salary, categories, tasks, or your account
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {SETTINGS_SECTIONS.map((section) => {
              const Icon = section.icon;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => openSection(section.id)}
                  className="group flex flex-col justify-between rounded-2xl border border-border bg-white p-4 sm:p-5 text-left shadow-sm shadow-fuchsia-950/[0.04] transition-all hover:border-primary/50 hover:bg-fuchsia-50/40 hover:shadow-md active:scale-[0.99] cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-pink-600 text-white shadow-sm shadow-fuchsia-500/25">
                      <Icon className="h-5 w-5" />
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>

                  <div className="mt-4 space-y-1">
                    <p className="text-sm sm:text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                      {section.title}
                    </p>
                    <p className="text-xs text-muted-foreground leading-snug">
                      {section.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={goBack}
              className="shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Go Back</span>
            </Button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">
                {activeMeta?.title}
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground truncate">
                {activeMeta?.description}
              </p>
            </div>
          </div>

          {activeSection === 'recurring' && <RecurringExpensesTab />}
          {activeSection === 'income' && <IncomeSettingsTab />}
          {activeSection === 'categories' && <CategoriesSettingsTab />}
          {activeSection === 'todo' && <TodoSettingsTab />}

          {activeSection === 'account' && (
            <div className="space-y-4">
              {banner && (
                <FeedbackBanner
                  type={banner.type}
                  message={banner.message}
                  onDismiss={() => setBanner(null)}
                />
              )}

              <Card>
                <CardHeader>
                  <CardTitle>Profile & Currency</CardTitle>
                  <CardDescription>
                    INR formatting and local timezone display are enabled across all modules
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveProfile} className="space-y-4 max-w-md">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-email">Email</Label>
                      <Input id="prof-email" value={user?.email ?? ''} disabled />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="prof-name">Display Name</Label>
                      <Input
                        id="prof-name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your name"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label>Currency</Label>
                        <Input value={profileQuery.data?.currency ?? 'INR'} disabled />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Timezone</Label>
                        <Input
                          value={Intl.DateTimeFormat().resolvedOptions().timeZone}
                          disabled
                        />
                      </div>
                    </div>

                    <Button type="submit" disabled={updateProfile.isPending}>
                      {updateProfile.isPending ? 'Saving...' : 'Save Profile'}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-primary" />
                    <span>Security & Session</span>
                  </CardTitle>
                  <CardDescription>
                    Protected by Supabase Auth and PostgreSQL Row Level Security (auth.uid() = user_id)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button variant="destructive" onClick={() => signOut()}>
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out Safely</span>
                  </Button>
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}

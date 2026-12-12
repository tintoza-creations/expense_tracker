import { useEffect, useState } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { FeedbackBanner } from '@/components/common/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CategoriesSettingsTab } from '@/features/categories/CategoriesSettingsTab';
import { IncomeSettingsTab } from '@/features/income/IncomeSettingsTab';
import { RecurringExpensesTab } from '@/features/recurring-expenses/RecurringExpensesTab';
import { TodoSettingsTab } from '@/features/settings/TodoSettingsTab';
import { useAuth } from '@/hooks/useAuth';
import { useFinanceMutations, useProfileQuery } from '@/hooks/useFinanceData';

export function SettingsPage() {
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure salary, recurring expense templates, categories, and your account
        </p>
      </div>

      <Tabs defaultValue="recurring" className="w-full">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="recurring">Recurring Expenses</TabsTrigger>
          <TabsTrigger value="income">Salary & Income</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
          <TabsTrigger value="todo">To Do</TabsTrigger>
          <TabsTrigger value="account">Account</TabsTrigger>
        </TabsList>

        <TabsContent value="recurring">
          <RecurringExpensesTab />
        </TabsContent>

        <TabsContent value="income">
          <IncomeSettingsTab />
        </TabsContent>

        <TabsContent value="categories">
          <CategoriesSettingsTab />
        </TabsContent>

        <TabsContent value="todo">
          <TodoSettingsTab />
        </TabsContent>

        <TabsContent value="account" className="space-y-4">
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
        </TabsContent>
      </Tabs>
    </div>
  );
}

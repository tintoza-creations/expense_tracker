import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, PiggyBank, Plus, Target, Trash2 } from 'lucide-react';
import { MonthSelector } from '@/components/common/MonthSelector';
import {
  EmptyState,
  ErrorState,
  FeedbackBanner,
  LoadingState,
} from '@/components/common/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { useFinanceMutations, useSavingsData } from '@/hooks/useFinanceData';
import { calculateGoalProgress } from '@/lib/calculations';
import { formatINR } from '@/lib/currency';
import type { SavingsGoal } from '@/types/database';
import {
  formatLocalDate,
  formatLocalDateTime,
  getCurrentMonthKey,
  localDateInputToUtcIso,
  toLocalDateInputValue,
} from '@/utils/dates';

const goalSchema = z.object({
  name: z.string().min(1, 'Goal name is required').max(100),
  target_amount: z.coerce.number().positive('Target amount must be > 0'),
  monthly_target: z.coerce.number().min(0, 'Monthly target cannot be negative'),
  target_date: z.string().optional(),
  color: z.string().min(4),
  notes: z.string().max(300).optional(),
});

const depositSchema = z.object({
  amount: z.coerce.number().positive('Deposit must be greater than 0'),
  contributedDate: z.string().min(1, 'Date is required'),
  notes: z.string().max(300).optional(),
});

type GoalFormValues = z.infer<typeof goalSchema>;
type DepositFormValues = z.infer<typeof depositSchema>;

const GOAL_COLORS = ['#c026d3', '#db2777', '#9333ea', '#e11d48', '#10b981'];

export function SavingsPage() {
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey);
  const [goalDialogOpen, setGoalDialogOpen] = useState(false);
  const [editGoal, setEditGoal] = useState<SavingsGoal | null>(null);
  const [depositGoal, setDepositGoal] = useState<SavingsGoal | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const savingsQuery = useSavingsData();
  const {
    upsertSavingsGoal,
    deleteSavingsGoal,
    createSavingsContribution,
    deleteSavingsContribution,
  } = useFinanceMutations();

  const goalForm = useForm<GoalFormValues>({
    resolver: zodResolver(goalSchema),
    defaultValues: {
      name: '',
      target_amount: 50000,
      monthly_target: 5000,
      target_date: '',
      color: '#c026d3',
      notes: '',
    },
  });

  const depositForm = useForm<DepositFormValues>({
    resolver: zodResolver(depositSchema),
    defaultValues: {
      amount: 5000,
      contributedDate: toLocalDateInputValue(),
      notes: '',
    },
  });

  useEffect(() => {
    if (editGoal) {
      goalForm.reset({
        name: editGoal.name,
        target_amount: editGoal.target_amount,
        monthly_target: editGoal.monthly_target,
        target_date: editGoal.target_date ?? '',
        color: editGoal.color || '#c026d3',
        notes: editGoal.notes ?? '',
      });
    } else if (goalDialogOpen) {
      goalForm.reset({
        name: '',
        target_amount: 50000,
        monthly_target: 5000,
        target_date: '',
        color: '#c026d3',
        notes: '',
      });
    }
  }, [editGoal, goalDialogOpen, goalForm]);

  useEffect(() => {
    if (depositGoal) {
      depositForm.reset({
        amount: depositGoal.monthly_target > 0 ? depositGoal.monthly_target : 1000,
        contributedDate: toLocalDateInputValue(),
        notes: '',
      });
    }
  }, [depositGoal, depositForm]);

  if (savingsQuery.isLoading) {
    return <LoadingState message="Loading savings goals..." />;
  }

  if (savingsQuery.error || !savingsQuery.data) {
    return (
      <ErrorState
        title="Could not load savings"
        error={savingsQuery.error}
        onRetry={() => savingsQuery.refetch()}
      />
    );
  }

  const { goals, contributions } = savingsQuery.data;
  const progressList = calculateGoalProgress(goals, contributions, monthKey);
  const totalAccumulated = progressList.reduce((sum, p) => sum + p.accumulated, 0);
  const monthTargetTotal = goals
    .filter((g) => g.is_active)
    .reduce((sum, g) => sum + g.monthly_target, 0);
  const monthContributedTotal = contributions
    .filter((c) => c.month_key === monthKey)
    .reduce((sum, c) => sum + c.amount, 0);

  const onSaveGoal = async (values: GoalFormValues) => {
    setBanner(null);
    try {
      await upsertSavingsGoal.mutateAsync({
        id: editGoal?.id,
        name: values.name.trim(),
        target_amount: values.target_amount,
        monthly_target: values.monthly_target,
        target_date: values.target_date || null,
        color: values.color,
        is_active: editGoal?.is_active ?? true,
        notes: values.notes?.trim() || null,
      });
      setBanner({
        type: 'success',
        message: editGoal ? `Updated "${values.name}".` : `Created savings goal "${values.name}".`,
      });
      setEditGoal(null);
      setGoalDialogOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save goal',
      });
    }
  };

  const onRecordDeposit = async (values: DepositFormValues) => {
    if (!depositGoal) return;
    setBanner(null);
    const derivedMonthKey = values.contributedDate.slice(0, 7);
    try {
      await createSavingsContribution.mutateAsync({
        savings_goal_id: depositGoal.id,
        month_key: derivedMonthKey,
        amount: values.amount,
        contributed_at: localDateInputToUtcIso(values.contributedDate),
        notes: values.notes?.trim() || null,
      });
      setBanner({
        type: 'success',
        message: `Deposited ${formatINR(values.amount)} into ${depositGoal.name}.`,
      });
      setDepositGoal(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to record deposit',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Savings & Goals</h1>
          <p className="text-sm text-muted-foreground">
            Track monthly savings targets, deposits, and cumulative goal progress
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthSelector monthKey={monthKey} onChange={setMonthKey} />
          <Button onClick={() => setGoalDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>New Goal</span>
          </Button>
        </div>
      </div>

      {banner && (
        <FeedbackBanner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      )}

      {/* Savings Overview Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="bg-gradient-to-br from-fuchsia-600 to-pink-600 text-white border-none">
          <CardHeader className="pb-2">
            <CardDescription className="text-fuchsia-100">Total Accumulated Savings</CardDescription>
            <CardTitle className="text-2xl font-bold">{formatINR(totalAccumulated)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-fuchsia-100/90">Across {goals.length} savings goal(s)</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Saved in {monthKey}</CardDescription>
            <CardTitle className="text-2xl font-bold">{formatINR(monthContributedTotal)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Monthly target: {formatINR(monthTargetTotal)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Remaining Monthly Target</CardDescription>
            <CardTitle className="text-2xl font-bold text-primary">
              {formatINR(Math.max(0, monthTargetTotal - monthContributedTotal))}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Only actual deposits reduce Available Balance
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Savings Goals Grid */}
      {progressList.length === 0 ? (
        <EmptyState
          icon={<Target className="h-5 w-5" />}
          title="No savings goals yet"
          description="Create a savings goal like Emergency Fund or Vacation to track monthly deposits."
          action={
            <Button size="sm" onClick={() => setGoalDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Create Savings Goal
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {progressList.map(({ goal, accumulated, monthContributed, percentComplete, remaining }) => (
            <Card key={goal.id}>
              <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: goal.color }}
                    />
                    <CardTitle className="text-base">{goal.name}</CardTitle>
                  </div>
                  <CardDescription>
                    Target {formatINR(goal.target_amount)}
                    {goal.target_date ? ` · By ${formatLocalDate(goal.target_date)}` : ''}
                  </CardDescription>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setEditGoal(goal)}
                    aria-label={`Edit ${goal.name}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => deleteSavingsGoal.mutateAsync(goal.id)}
                    aria-label={`Delete ${goal.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">
                      {formatINR(accumulated)} saved
                    </span>
                    <span className="font-semibold text-primary">{percentComplete}%</span>
                  </div>
                  <Progress value={percentComplete} indicatorColor={goal.color} />
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Remaining: {formatINR(remaining)}</span>
                    <span>
                      This month: {formatINR(monthContributed)} / {formatINR(goal.monthly_target)}
                    </span>
                  </div>
                </div>

                <Button
                  size="sm"
                  className="w-full"
                  onClick={() => setDepositGoal(goal)}
                >
                  <PiggyBank className="h-4 w-4" />
                  <span>Add Savings Deposit</span>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Recent Contributions */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Savings Deposits</CardTitle>
          <CardDescription>Actual contributions recorded against your goals</CardDescription>
        </CardHeader>
        <CardContent>
          {contributions.length === 0 ? (
            <p className="text-xs text-muted-foreground">No deposits recorded yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {contributions.slice(0, 10).map((c) => (
                <div key={c.id} className="flex items-center justify-between py-3 gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">
                        {c.savings_goals?.name ?? 'Savings Deposit'}
                      </p>
                      <Badge variant="default">{c.month_key}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatLocalDateTime(c.contributed_at)}
                      {c.notes ? ` · ${c.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-primary">
                      {formatINR(c.amount)}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => deleteSavingsContribution.mutateAsync(c.id)}
                      aria-label="Delete contribution"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Goal Dialog */}
      <Dialog
        open={goalDialogOpen || Boolean(editGoal)}
        onOpenChange={(open) => {
          if (!open) {
            setGoalDialogOpen(false);
            setEditGoal(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editGoal ? 'Edit Savings Goal' : 'Create Savings Goal'}</DialogTitle>
            <DialogDescription>
              Set a target amount and optional monthly contribution target.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={goalForm.handleSubmit(onSaveGoal)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="goal-name">Goal Name</Label>
              <Input
                id="goal-name"
                placeholder="e.g., Emergency Fund"
                {...goalForm.register('name')}
              />
              {goalForm.formState.errors.name && (
                <p className="text-xs text-destructive">{goalForm.formState.errors.name.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="goal-target">Target Amount (₹)</Label>
                <Input
                  id="goal-target"
                  type="number"
                  step="0.01"
                  {...goalForm.register('target_amount')}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="goal-monthly">Monthly Target (₹)</Label>
                <Input
                  id="goal-monthly"
                  type="number"
                  step="0.01"
                  {...goalForm.register('monthly_target')}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="goal-date">Target Date (optional)</Label>
              <Input id="goal-date" type="date" {...goalForm.register('target_date')} />
            </div>

            <div className="space-y-1.5">
              <Label>Accent Color</Label>
              <div className="flex gap-2">
                {GOAL_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => goalForm.setValue('color', color)}
                    className={`h-7 w-7 rounded-full border-2 transition-transform cursor-pointer ${
                      goalForm.watch('color') === color
                        ? 'scale-110 border-foreground'
                        : 'border-transparent'
                    }`}
                    style={{ backgroundColor: color }}
                    aria-label={`Color ${color}`}
                  />
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setGoalDialogOpen(false);
                  setEditGoal(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={upsertSavingsGoal.isPending}>
                {editGoal ? 'Save Changes' : 'Create Goal'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deposit Dialog */}
      <Dialog open={Boolean(depositGoal)} onOpenChange={(open) => !open && setDepositGoal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deposit to {depositGoal?.name}</DialogTitle>
            <DialogDescription>
              Record an actual savings contribution. This updates your Total Savings and Available Balance.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={depositForm.handleSubmit(onRecordDeposit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="dep-amount">Amount (₹)</Label>
              <Input
                id="dep-amount"
                type="number"
                step="0.01"
                {...depositForm.register('amount')}
              />
              {depositForm.formState.errors.amount && (
                <p className="text-xs text-destructive">
                  {depositForm.formState.errors.amount.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dep-date">Deposit Date</Label>
              <Input id="dep-date" type="date" {...depositForm.register('contributedDate')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dep-notes">Notes (optional)</Label>
              <Input
                id="dep-notes"
                placeholder="e.g., Monthly SIP / RD transfer"
                {...depositForm.register('notes')}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDepositGoal(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createSavingsContribution.isPending}>
                {createSavingsContribution.isPending ? 'Saving...' : 'Confirm Deposit'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

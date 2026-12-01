import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { MonthSelector } from '@/components/common/MonthSelector';
import {
  EmptyState,
  ErrorState,
  FeedbackBanner,
  LoadingState,
} from '@/components/common/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import {
  useCategoriesQuery,
  useExpenseItemPayments,
  useFinanceMutations,
  useMonthlyPlanData,
} from '@/hooks/useFinanceData';
import { calculateMonthlySummary } from '@/lib/calculations';
import { formatINR } from '@/lib/currency';
import { generateMonthlyPlan } from '@/services/financeService';
import type { MonthlyExpense } from '@/types/database';
import {
  formatLocalDate,
  formatLocalDateTime,
  getCurrentMonthKey,
  localDateInputToUtcIso,
  toLocalDateInputValue,
} from '@/utils/dates';

const paymentSchema = z.object({
  amount: z.coerce.number().positive('Enter an amount greater than 0'),
  paymentDate: z.string().min(1, 'Choose a payment date'),
  notes: z.string().max(300).optional(),
});

const itemSchema = z.object({
  title: z.string().min(1, 'Title is required').max(120),
  planned_amount: z.coerce.number().min(0, 'Amount cannot be negative'),
  category_id: z.string().min(1, 'Category is required'),
  due_date: z.string().optional(),
  notes: z.string().max(300).optional(),
});

type PaymentFormValues = z.infer<typeof paymentSchema>;
type ItemFormValues = z.infer<typeof itemSchema>;

export function MonthlyPlanPage() {
  const { user } = useAuth();
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [payItem, setPayItem] = useState<MonthlyExpense | null>(null);
  const [historyItem, setHistoryItem] = useState<MonthlyExpense | null>(null);
  const [editItem, setEditItem] = useState<MonthlyExpense | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const planQuery = useMonthlyPlanData(monthKey);
  const categoriesQuery = useCategoriesQuery();
  const paymentsQuery = useExpenseItemPayments(historyItem?.id ?? null);
  const {
    recordPayment,
    createMonthlyExpense,
    updateMonthlyExpense,
    deleteMonthlyExpense,
    deleteTransaction,
  } = useFinanceMutations();

  const payForm = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      amount: 0,
      paymentDate: toLocalDateInputValue(),
      notes: '',
    },
  });

  const itemForm = useForm<ItemFormValues>({
    resolver: zodResolver(itemSchema),
    defaultValues: {
      title: '',
      planned_amount: 0,
      category_id: '',
      due_date: `${monthKey}-05`,
      notes: '',
    },
  });

  useEffect(() => {
    if (payItem) {
      const remaining = Math.max(0, payItem.planned_amount - payItem.paid_amount);
      payForm.reset({
        amount: remaining > 0 ? remaining : payItem.planned_amount,
        paymentDate: toLocalDateInputValue(),
        notes: '',
      });
    }
  }, [payItem, payForm]);

  useEffect(() => {
    if (editItem) {
      itemForm.reset({
        title: editItem.title,
        planned_amount: editItem.planned_amount,
        category_id: editItem.category_id ?? '',
        due_date: editItem.due_date ?? `${monthKey}-05`,
        notes: editItem.notes ?? '',
      });
    } else if (addOpen) {
      const defaultCatId = categoriesQuery.data?.[0]?.id ?? '';
      itemForm.reset({
        title: '',
        planned_amount: 0,
        category_id: defaultCatId,
        due_date: `${monthKey}-10`,
        notes: '',
      });
    }
  }, [editItem, addOpen, monthKey, categoriesQuery.data, itemForm]);

  if (planQuery.isLoading) {
    return <LoadingState message="Loading monthly checklist..." />;
  }

  if (planQuery.error || !planQuery.data) {
    return (
      <ErrorState
        title="Could not load monthly plan"
        error={planQuery.error}
        onRetry={() => planQuery.refetch()}
      />
    );
  }

  const { budget, monthlyExpenses, transactions, savingsContributions } = planQuery.data;
  const categories = categoriesQuery.data ?? [];
  const summary = calculateMonthlySummary({
    budget,
    monthlyExpenses,
    transactions,
    savingsContributions,
  });

  const completionPct =
    summary.totalPlannedExpenses > 0
      ? Math.min(100, Math.round((summary.checklistPaidAmount / summary.totalPlannedExpenses) * 100))
      : 0;

  const handleSyncTemplates = async () => {
    if (!user) return;
    setSyncing(true);
    setBanner(null);
    try {
      await generateMonthlyPlan(user.id, monthKey);
      await planQuery.refetch();
      setBanner({
        type: 'success',
        message: 'Synced active recurring templates without altering existing paid items.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to sync templates',
      });
    } finally {
      setSyncing(false);
    }
  };

  const onRecordPayment = async (values: PaymentFormValues) => {
    if (!payItem) return;
    setBanner(null);
    try {
      await recordPayment.mutateAsync({
        monthlyExpenseId: payItem.id,
        amount: values.amount,
        occurredAt: localDateInputToUtcIso(values.paymentDate),
        notes: values.notes?.trim() || null,
      });
      setBanner({
        type: 'success',
        message: `Recorded ${formatINR(values.amount)} payment for ${payItem.title}.`,
      });
      setPayItem(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Payment failed',
      });
    }
  };

  const onSaveItem = async (values: ItemFormValues) => {
    setBanner(null);
    const cat = categories.find((c) => c.id === values.category_id);
    const categoryName = cat?.name ?? 'Other';
    const categoryColor = cat?.color ?? '#c026d3';

    try {
      if (editItem) {
        await updateMonthlyExpense.mutateAsync({
          id: editItem.id,
          payload: {
            title: values.title.trim(),
            planned_amount: values.planned_amount,
            category_id: cat?.id ?? null,
            category_name: categoryName,
            category_color: categoryColor,
            due_date: values.due_date || null,
            notes: values.notes?.trim() || null,
          },
        });
        setBanner({ type: 'success', message: `Updated "${values.title}" for ${monthKey}.` });
        setEditItem(null);
      } else if (budget) {
        await createMonthlyExpense.mutateAsync({
          monthly_budget_id: budget.id,
          month_key: monthKey,
          title: values.title.trim(),
          planned_amount: values.planned_amount,
          category_id: cat?.id ?? null,
          category_name: categoryName,
          category_color: categoryColor,
          due_date: values.due_date || null,
          notes: values.notes?.trim() || null,
        });
        setBanner({ type: 'success', message: `Added "${values.title}" to ${monthKey}.` });
        setAddOpen(false);
      }
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not save expense item',
      });
    }
  };

  const handleDeleteChecklistItem = async (item: MonthlyExpense) => {
    try {
      await deleteMonthlyExpense.mutateAsync(item.id);
      setBanner({ type: 'success', message: `Removed "${item.title}" from ${monthKey}.` });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not remove item',
      });
    }
  };

  const handleDeletePaymentRecord = async (txnId: string) => {
    try {
      await deleteTransaction.mutateAsync(txnId);
      await paymentsQuery.refetch();
      setBanner({
        type: 'success',
        message: 'Payment reversed and monthly item balance updated.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to reverse payment',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Monthly Plan</h1>
          <p className="text-sm text-muted-foreground">
            Recurring snapshots, partial payments & monthly checklist tracking
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthSelector monthKey={monthKey} onChange={setMonthKey} />
          <Button variant="outline" size="sm" onClick={handleSyncTemplates} disabled={syncing}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Sync Templates</span>
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>Add Item</span>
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

      {/* Monthly Summary Strip */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Total Planned Expenses</p>
              <p className="text-xl font-bold mt-0.5">
                {formatINR(summary.totalPlannedExpenses)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total Amount Paid</p>
              <p className="text-xl font-bold text-emerald-700 mt-0.5">
                {formatINR(summary.checklistPaidAmount)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Pending Remaining</p>
              <p className="text-xl font-bold text-primary mt-0.5">
                {formatINR(summary.pendingExpenses)}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Checklist progress ({summary.paidCount} paid · {summary.partialCount} partial ·{' '}
                {summary.pendingCount} pending)
              </span>
              <span className="font-semibold text-primary">{completionPct}%</span>
            </div>
            <Progress value={completionPct} />
          </div>
        </CardContent>
      </Card>

      {/* Checklist Items */}
      {monthlyExpenses.length === 0 ? (
        <EmptyState
          title="No planned expenses for this month"
          description="Click Sync Templates to generate items from your recurring settings, or add a one-time monthly item."
          action={
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Monthly Expense
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {monthlyExpenses.map((item) => {
            const remaining = Math.max(0, item.planned_amount - item.paid_amount);
            const pct =
              item.planned_amount > 0
                ? Math.min(100, Math.round((item.paid_amount / item.planned_amount) * 100))
                : 0;

            return (
              <Card key={item.id} className="transition-shadow hover:shadow-md">
                <CardContent className="p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: item.category_color }}
                        />
                        <h3 className="text-base font-semibold text-foreground">{item.title}</h3>
                        <Badge variant="outline">{item.category_name}</Badge>
                        {item.status === 'paid' && (
                          <Badge variant="success">
                            <CheckCircle2 className="mr-1 h-3 w-3" /> Paid
                          </Badge>
                        )}
                        {item.status === 'partial' && (
                          <Badge variant="warning">
                            <Clock className="mr-1 h-3 w-3" /> Partial
                          </Badge>
                        )}
                        {item.status === 'pending' && <Badge variant="danger">Pending</Badge>}
                      </div>

                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                        <span>Planned: {formatINR(item.planned_amount)}</span>
                        <span>
                          Paid:{' '}
                          <strong className="text-foreground">{formatINR(item.paid_amount)}</strong>
                        </span>
                        <span>
                          Remaining:{' '}
                          <strong className="text-primary">{formatINR(remaining)}</strong>
                        </span>
                        {item.due_date && <span>Due: {formatLocalDate(item.due_date)}</span>}
                        {item.last_paid_at && (
                          <span>Last paid: {formatLocalDateTime(item.last_paid_at)}</span>
                        )}
                      </div>

                      {item.notes && (
                        <p className="text-xs text-muted-foreground italic">{item.notes}</p>
                      )}

                      <Progress
                        value={pct}
                        className="h-2 max-w-md"
                        indicatorColor={item.status === 'paid' ? '#10b981' : item.category_color}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant={item.status === 'paid' ? 'outline' : 'default'}
                        onClick={() => setPayItem(item)}
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>{item.status === 'paid' ? 'Add Extra Pay' : 'Pay / Partial'}</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setHistoryItem(item)}
                        title="Partial payment history"
                      >
                        <History className="h-3.5 w-3.5" />
                        <span>History</span>
                      </Button>

                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setEditItem(item)}
                        aria-label={`Edit ${item.title}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>

                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => handleDeleteChecklistItem(item)}
                        aria-label={`Remove ${item.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pay / Partial Payment Dialog */}
      <Dialog open={Boolean(payItem)} onOpenChange={(open) => !open && setPayItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Payment — {payItem?.title}</DialogTitle>
            <DialogDescription>
              Planned {formatINR(payItem?.planned_amount)} · Paid so far{' '}
              {formatINR(payItem?.paid_amount)}. Supports full or partial payments.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={payForm.handleSubmit(onRecordPayment)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pay-amount">Payment Amount (₹)</Label>
              <Input
                id="pay-amount"
                type="number"
                step="0.01"
                {...payForm.register('amount')}
              />
              {payForm.formState.errors.amount && (
                <p className="text-xs text-destructive">
                  {payForm.formState.errors.amount.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pay-date">Payment Date</Label>
              <Input id="pay-date" type="date" {...payForm.register('paymentDate')} />
              {payForm.formState.errors.paymentDate && (
                <p className="text-xs text-destructive">
                  {payForm.formState.errors.paymentDate.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pay-notes">Notes (optional)</Label>
              <Input
                id="pay-notes"
                placeholder="e.g., UPI transfer / 1st installment"
                {...payForm.register('notes')}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setPayItem(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={recordPayment.isPending}>
                {recordPayment.isPending ? 'Saving...' : 'Confirm Payment'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Partial Payment History Dialog */}
      <Dialog open={Boolean(historyItem)} onOpenChange={(open) => !open && setHistoryItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Payment History — {historyItem?.title}</DialogTitle>
            <DialogDescription>
              Individual payments recorded against this monthly checklist item
            </DialogDescription>
          </DialogHeader>

          {paymentsQuery.isLoading ? (
            <LoadingState message="Loading payment history..." />
          ) : (paymentsQuery.data?.length ?? 0) === 0 ? (
            <EmptyState
              title="No payments recorded yet"
              description="Use Pay / Partial to record your first payment for this item."
            />
          ) : (
            <div className="divide-y divide-border">
              {paymentsQuery.data?.map((txn) => (
                <div key={txn.id} className="flex items-center justify-between py-3 gap-3">
                  <div>
                    <p className="text-sm font-semibold">{formatINR(txn.amount)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatLocalDateTime(txn.occurred_at)}
                    </p>
                    {txn.notes && (
                      <p className="text-xs text-muted-foreground italic mt-0.5">{txn.notes}</p>
                    )}
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => handleDeletePaymentRecord(txn.id)}
                    title="Reverse payment"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add / Edit Monthly Expense Item Dialog */}
      <Dialog
        open={addOpen || Boolean(editItem)}
        onOpenChange={(open) => {
          if (!open) {
            setAddOpen(false);
            setEditItem(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editItem ? `Edit Monthly Item — ${editItem.title}` : 'Add Monthly Expense Item'}
            </DialogTitle>
            <DialogDescription>
              Changes here apply only to {monthKey} and keep past months & templates untouched.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={itemForm.handleSubmit(onSaveItem)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="item-title">Title</Label>
              <Input id="item-title" placeholder="e.g., Internet Bill" {...itemForm.register('title')} />
              {itemForm.formState.errors.title && (
                <p className="text-xs text-destructive">{itemForm.formState.errors.title.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="item-amount">Planned Amount (₹)</Label>
                <Input
                  id="item-amount"
                  type="number"
                  step="0.01"
                  {...itemForm.register('planned_amount')}
                />
                {itemForm.formState.errors.planned_amount && (
                  <p className="text-xs text-destructive">
                    {itemForm.formState.errors.planned_amount.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={itemForm.watch('category_id')}
                  onValueChange={(val) => itemForm.setValue('category_id', val)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="item-due">Due Date</Label>
              <Input id="item-due" type="date" {...itemForm.register('due_date')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="item-notes">Notes</Label>
              <Input id="item-notes" placeholder="Optional note" {...itemForm.register('notes')} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAddOpen(false);
                  setEditItem(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createMonthlyExpense.isPending || updateMonthlyExpense.isPending}
              >
                {editItem ? 'Save Changes' : 'Add to Month'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

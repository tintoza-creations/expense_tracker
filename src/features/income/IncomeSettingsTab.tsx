import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Pencil,
  Plus,
  Trash2,
  Undo2,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  useAllTransactions,
  useFinanceMutations,
  useIncomeSourcesQuery,
} from '@/hooks/useFinanceData';
import { formatINR } from '@/lib/currency';
import type { IncomeSource, Transaction } from '@/types/database';
import {
  formatLocalDateTime,
  formatMonthLabel,
  getCurrentMonthKey,
  getRecentMonthKeys,
  localDateInputToUtcIso,
} from '@/utils/dates';

const incomeSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  amount: z.coerce.number().min(0, 'Amount cannot be negative'),
  frequency: z.enum(['monthly', 'one_time']),
  is_salary: z.boolean(),
  is_active: z.boolean(),
  notes: z.string().max(300).optional(),
});

type IncomeFormValues = z.infer<typeof incomeSchema>;

function findCreditTransaction(
  transactions: Transaction[],
  source: IncomeSource,
  monthKey: string
): Transaction | undefined {
  return transactions.find(
    (t) =>
      t.type === 'income' &&
      t.month_key === monthKey &&
      (t.income_source_id === source.id || (!t.income_source_id && t.title === source.name))
  );
}

export function IncomeSettingsTab() {
  const currentMonthKey = getCurrentMonthKey();
  const [selectedMonthKey, setSelectedMonthKey] = useState(currentMonthKey);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);

  const query = useIncomeSourcesQuery();
  const txnsQuery = useAllTransactions();
  const { upsertIncomeSource, deleteIncomeSource, createTransaction, deleteTransaction } =
    useFinanceMutations();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<IncomeSource | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const form = useForm<IncomeFormValues>({
    resolver: zodResolver(incomeSchema),
    defaultValues: {
      name: '',
      amount: 0,
      frequency: 'monthly',
      is_salary: true,
      is_active: true,
      notes: '',
    },
  });

  useEffect(() => {
    if (editing) {
      form.reset({
        name: editing.name,
        amount: editing.amount,
        frequency: editing.frequency,
        is_salary: editing.is_salary,
        is_active: editing.is_active,
        notes: editing.notes ?? '',
      });
    } else if (dialogOpen) {
      form.reset({
        name: '',
        amount: 0,
        frequency: 'monthly',
        is_salary: false,
        is_active: true,
        notes: '',
      });
    }
  }, [editing, dialogOpen, form]);

  const monthListForSource = useMemo(
    () => getRecentMonthKeys(selectedMonthKey, 6).reverse(),
    [selectedMonthKey]
  );

  if (query.isLoading || txnsQuery.isLoading) {
    return <LoadingState message="Loading salary & income sources..." />;
  }
  if (query.error) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (txnsQuery.error) return <ErrorState error={txnsQuery.error} onRetry={() => txnsQuery.refetch()} />;

  const sources = query.data ?? [];
  const allTransactions = txnsQuery.data ?? [];
  const monthlySources = sources.filter((s) => s.frequency === 'monthly');

  const onSubmit = async (values: IncomeFormValues) => {
    setBanner(null);
    try {
      await upsertIncomeSource.mutateAsync({
        id: editing?.id,
        name: values.name.trim(),
        amount: values.amount,
        frequency: values.frequency,
        is_salary: values.is_salary,
        is_active: values.is_active,
        notes: values.notes?.trim() || null,
      });
      setBanner({
        type: 'success',
        message: editing ? `Updated "${values.name}".` : `Added "${values.name}".`,
      });
      setEditing(null);
      setDialogOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not save income source',
      });
    }
  };

  const handleCreditForMonth = async (source: IncomeSource, monthKey: string) => {
    setBanner(null);
    if (source.amount <= 0) {
      setBanner({
        type: 'error',
        message: `Set an amount greater than ₹0 for "${source.name}" before crediting.`,
      });
      return;
    }

    const existing = findCreditTransaction(allTransactions, source, monthKey);
    if (existing) {
      setBanner({
        type: 'error',
        message: `"${source.name}" is already credited for ${formatMonthLabel(monthKey)}.`,
      });
      return;
    }

    const occurredAt =
      monthKey === currentMonthKey
        ? new Date().toISOString()
        : localDateInputToUtcIso(`${monthKey}-01`);

    try {
      await createTransaction.mutateAsync({
        month_key: monthKey,
        type: 'income',
        title: source.name,
        amount: source.amount,
        category_name: 'Income',
        income_source_id: source.id,
        occurred_at: occurredAt,
        notes: `Credited for ${formatMonthLabel(monthKey)}`,
      });
      setBanner({
        type: 'success',
        message: `Credited ${formatINR(source.amount)} (${source.name}) for ${formatMonthLabel(monthKey)}. Your balance is updated.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to credit income',
      });
    }
  };

  const handleUndoCredit = async (txn: Transaction, sourceName: string, monthKey: string) => {
    setBanner(null);
    try {
      await deleteTransaction.mutateAsync(txn.id);
      setBanner({
        type: 'success',
        message: `Reversed credit for "${sourceName}" (${formatMonthLabel(monthKey)}).`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to reverse credit',
      });
    }
  };

  return (
    <div className="space-y-5">
      {banner && (
        <FeedbackBanner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      )}

      {/* Monthly Credit Tracker */}
      {monthlySources.length > 0 && (
        <Card className="border-fuchsia-200 bg-gradient-to-br from-fuchsia-50/70 via-white to-pink-50/50">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CalendarCheck2 className="h-4 w-4 text-primary" />
                <span>Monthly Income Credit</span>
              </CardTitle>
              <CardDescription>
                Allowance & salary only update your Available Balance once you click Credit for that month.
              </CardDescription>
            </div>
            <MonthSelector monthKey={selectedMonthKey} onChange={setSelectedMonthKey} />
          </CardHeader>

          <CardContent className="space-y-3">
            {monthlySources.map((src) => {
              const creditedTxn = findCreditTransaction(allTransactions, src, selectedMonthKey);
              const isExpanded = expandedSourceId === src.id;

              return (
                <div
                  key={`credit-${src.id}`}
                  className="rounded-xl border border-border bg-white p-3.5 space-y-3"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold">{src.name}</p>
                        <span className="text-sm font-bold text-primary">
                          {formatINR(src.amount)}
                        </span>
                        {!src.is_active && <Badge variant="warning">Inactive</Badge>}
                        {creditedTxn ? (
                          <Badge variant="success">
                            <CheckCircle2 className="mr-1 h-3 w-3" /> Credited
                          </Badge>
                        ) : (
                          <Badge variant="outline">
                            <Clock className="mr-1 h-3 w-3 text-amber-600" /> Not Credited
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {creditedTxn
                          ? `Credited ${formatINR(creditedTxn.amount)} on ${formatLocalDateTime(creditedTxn.occurred_at)}`
                          : `Pending credit for ${formatMonthLabel(selectedMonthKey)}`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {creditedTxn ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleUndoCredit(creditedTxn, src.name, selectedMonthKey)
                          }
                          disabled={deleteTransaction.isPending}
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          <span>Undo Credit</span>
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => handleCreditForMonth(src, selectedMonthKey)}
                          disabled={!src.is_active || createTransaction.isPending}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {createTransaction.isPending
                              ? 'Crediting...'
                              : `Credit ${formatINR(src.amount)}`}
                          </span>
                        </Button>
                      )}

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setExpandedSourceId(isExpanded ? null : src.id)
                        }
                      >
                        <span>Monthly List</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-border pt-3 space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">
                        Month-by-month credit history ({src.name})
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {monthListForSource.map((mKey) => {
                          const txn = findCreditTransaction(allTransactions, src, mKey);
                          const isCurrent = mKey === currentMonthKey;
                          return (
                            <div
                              key={mKey}
                              className="flex items-center justify-between rounded-lg border border-border/80 bg-fuchsia-50/30 px-3 py-2 text-xs"
                            >
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold">
                                    {formatMonthLabel(mKey)}
                                  </span>
                                  {isCurrent && <Badge variant="primary">Current</Badge>}
                                </div>
                                <p className="text-[11px] text-muted-foreground mt-0.5">
                                  {txn ? `Credited ${formatINR(txn.amount)}` : 'Not credited yet'}
                                </p>
                              </div>

                              {txn ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                                  onClick={() => handleUndoCredit(txn, src.name, mKey)}
                                  disabled={deleteTransaction.isPending}
                                >
                                  Undo
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() => handleCreditForMonth(src, mKey)}
                                  disabled={!src.is_active || createTransaction.isPending}
                                >
                                  Credit
                                </Button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Salary & Income Templates */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Salary & Income Templates</CardTitle>
            <CardDescription>
              Manage your salary, allowances, and recurring income sources
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>Add Income</span>
          </Button>
        </CardHeader>
        <CardContent>
          {sources.length === 0 ? (
            <EmptyState
              title="No income sources configured"
              description="Add your monthly salary, allowance, or side income template."
            />
          ) : (
            <div className="divide-y divide-border">
              {sources.map((src) => (
                <div
                  key={src.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">{src.name}</p>
                      {src.is_salary && <Badge variant="primary">Salary</Badge>}
                      <Badge variant="outline" className="capitalize">
                        {src.frequency.replace('_', ' ')}
                      </Badge>
                      {!src.is_active && <Badge variant="warning">Inactive</Badge>}
                    </div>
                    {src.notes && (
                      <p className="text-xs text-muted-foreground mt-0.5">{src.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold">{formatINR(src.amount)}</span>
                    <Switch
                      checked={src.is_active}
                      onCheckedChange={(checked) =>
                        upsertIncomeSource.mutate({ ...src, is_active: checked })
                      }
                      aria-label={`Toggle ${src.name}`}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setEditing(src)}
                      aria-label={`Edit ${src.name}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => deleteIncomeSource.mutateAsync(src.id)}
                      aria-label={`Delete ${src.name}`}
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

      <Dialog
        open={dialogOpen || Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) {
            setDialogOpen(false);
            setEditing(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Income Source' : 'Add Income Source'}</DialogTitle>
            <DialogDescription>
              Configure your salary, allowance, or additional recurring income template.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="inc-name">Name</Label>
              <Input id="inc-name" placeholder="e.g., Monthly Salary" {...form.register('name')} />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="inc-amount">Amount (₹)</Label>
                <Input id="inc-amount" type="number" step="0.01" {...form.register('amount')} />
              </div>

              <div className="space-y-1.5">
                <Label>Frequency</Label>
                <Select
                  value={form.watch('frequency')}
                  onValueChange={(v) => form.setValue('frequency', v as 'monthly' | 'one_time')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="one_time">One-time</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-3">
              <div>
                <p className="text-sm font-medium">Primary Salary</p>
                <p className="text-xs text-muted-foreground">Mark as primary salary source</p>
              </div>
              <Switch
                checked={form.watch('is_salary')}
                onCheckedChange={(v) => form.setValue('is_salary', v)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inc-notes">Notes (optional)</Label>
              <Input id="inc-notes" {...form.register('notes')} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDialogOpen(false);
                  setEditing(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={upsertIncomeSource.isPending}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

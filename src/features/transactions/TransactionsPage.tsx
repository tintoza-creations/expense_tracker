import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowDownRight,
  ArrowUpRight,
  PiggyBank,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  useAllTransactions,
  useCategoriesQuery,
  useFinanceMutations,
  useSavingsData,
} from '@/hooks/useFinanceData';
import { formatINR } from '@/lib/currency';
import {
  formatLocalDateTime,
  localDateInputToUtcIso,
  toLocalDateInputValue,
} from '@/utils/dates';

const txnSchema = z.object({
  type: z.enum(['income', 'expense']),
  title: z.string().min(1, 'Title is required').max(120),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  category_id: z.string().optional(),
  occurredDate: z.string().min(1, 'Date is required'),
  notes: z.string().max(300).optional(),
});

type TxnFormValues = z.infer<typeof txnSchema>;

interface UnifiedRow {
  id: string;
  kind: 'income' | 'expense' | 'savings';
  title: string;
  subtitle: string;
  amount: number;
  occurredAt: string;
  monthKey: string;
  notes: string | null;
  linkedChecklist: boolean;
}

export function TransactionsPage() {
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense' | 'savings'>('all');
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const txnsQuery = useAllTransactions();
  const savingsQuery = useSavingsData();
  const categoriesQuery = useCategoriesQuery();
  const { createTransaction, deleteTransaction, deleteSavingsContribution } = useFinanceMutations();

  const form = useForm<TxnFormValues>({
    resolver: zodResolver(txnSchema),
    defaultValues: {
      type: 'expense',
      title: '',
      amount: 0,
      category_id: '',
      occurredDate: toLocalDateInputValue(),
      notes: '',
    },
  });

  const rows = useMemo<UnifiedRow[]>(() => {
    const txns = (txnsQuery.data ?? []).map<UnifiedRow>((t) => ({
      id: t.id,
      kind: t.type,
      title: t.title,
      subtitle: t.category_name,
      amount: t.amount,
      occurredAt: t.occurred_at,
      monthKey: t.month_key,
      notes: t.notes,
      linkedChecklist: Boolean(t.monthly_expense_id),
    }));

    const savings = (savingsQuery.data?.contributions ?? []).map<UnifiedRow>((c) => ({
      id: c.id,
      kind: 'savings',
      title: c.savings_goals?.name ?? 'Savings Deposit',
      subtitle: 'Savings Contribution',
      amount: c.amount,
      occurredAt: c.contributed_at,
      monthKey: c.month_key,
      notes: c.notes,
      linkedChecklist: false,
    }));

    return [...txns, ...savings]
      .filter((row) => (filterType === 'all' ? true : row.kind === filterType))
      .filter((row) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          row.title.toLowerCase().includes(q) ||
          row.subtitle.toLowerCase().includes(q) ||
          row.monthKey.includes(q)
        );
      })
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  }, [txnsQuery.data, savingsQuery.data, filterType, search]);

  if (txnsQuery.isLoading || savingsQuery.isLoading) {
    return <LoadingState message="Loading transaction history..." />;
  }

  if (txnsQuery.error) {
    return (
      <ErrorState
        title="Could not load transactions"
        error={txnsQuery.error}
        onRetry={() => txnsQuery.refetch()}
      />
    );
  }

  const categories = categoriesQuery.data ?? [];

  const handleAddTransaction = async (values: TxnFormValues) => {
    setBanner(null);
    const monthKey = values.occurredDate.slice(0, 7);
    const cat = categories.find((c) => c.id === values.category_id);

    try {
      await createTransaction.mutateAsync({
        month_key: monthKey,
        type: values.type,
        title: values.title.trim(),
        amount: values.amount,
        category_id: values.type === 'expense' ? cat?.id ?? null : null,
        category_name: values.type === 'income' ? 'Income' : cat?.name ?? 'General',
        occurred_at: localDateInputToUtcIso(values.occurredDate),
        notes: values.notes?.trim() || null,
      });
      setBanner({ type: 'success', message: `Added ${values.type} "${values.title}".` });
      form.reset({
        type: 'expense',
        title: '',
        amount: 0,
        category_id: '',
        occurredDate: toLocalDateInputValue(),
        notes: '',
      });
      setDialogOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to create transaction',
      });
    }
  };

  const handleDeleteRow = async (row: UnifiedRow) => {
    setBanner(null);
    try {
      if (row.kind === 'savings') {
        await deleteSavingsContribution.mutateAsync(row.id);
      } else {
        await deleteTransaction.mutateAsync(row.id);
      }
      setBanner({ type: 'success', message: `Deleted "${row.title}".` });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not delete record',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Transactions</h1>
          <p className="text-sm text-muted-foreground">
            Unified history of received income, expense payments, and savings deposits
          </p>
        </div>
        <Button onClick={() => setDialogOpen(true)}>
          <Plus className="h-4 w-4" />
          <span>Record Transaction</span>
        </Button>
      </div>

      {banner && (
        <FeedbackBanner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      )}

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'income', 'expense', 'savings'] as const).map((t) => (
            <Button
              key={t}
              size="sm"
              variant={filterType === t ? 'default' : 'outline'}
              onClick={() => setFilterType(t)}
              className="capitalize"
            >
              {t}
            </Button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search title, category, month..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No matching transactions"
          description="Record an income or expense transaction, pay an item in Monthly Plan, or deposit to Savings."
          action={
            <Button size="sm" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Transaction
            </Button>
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0 divide-y divide-border">
            {rows.map((row) => (
              <div
                key={`${row.kind}-${row.id}`}
                className="flex items-center justify-between gap-3 px-5 py-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      row.kind === 'income'
                        ? 'bg-emerald-100 text-emerald-700'
                        : row.kind === 'savings'
                          ? 'bg-secondary text-primary'
                          : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {row.kind === 'income' ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : row.kind === 'savings' ? (
                      <PiggyBank className="h-4 w-4" />
                    ) : (
                      <ArrowDownRight className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold">{row.title}</p>
                      <Badge variant="outline">{row.subtitle}</Badge>
                      {row.linkedChecklist && <Badge variant="default">Monthly Plan</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {formatLocalDateTime(row.occurredAt)}
                      {row.notes ? ` · ${row.notes}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <p
                    className={`text-sm font-bold ${
                      row.kind === 'income'
                        ? 'text-emerald-700'
                        : row.kind === 'savings'
                          ? 'text-primary'
                          : 'text-rose-700'
                    }`}
                  >
                    {row.kind === 'income' ? '+' : '−'}
                    {formatINR(row.amount)}
                  </p>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => handleDeleteRow(row)}
                    aria-label={`Delete ${row.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Add Transaction Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Transaction</DialogTitle>
            <DialogDescription>
              Log actual received income or an ad-hoc expense outside your checklist.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit(handleAddTransaction)} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select
                value={form.watch('type')}
                onValueChange={(v) => form.setValue('type', v as 'income' | 'expense')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="expense">Expense</SelectItem>
                  <SelectItem value="income">Income</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="txn-title">Title</Label>
              <Input
                id="txn-title"
                placeholder={form.watch('type') === 'income' ? 'e.g., Bonus / Freelance' : 'e.g., Coffee / Groceries'}
                {...form.register('title')}
              />
              {form.formState.errors.title && (
                <p className="text-xs text-destructive">{form.formState.errors.title.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="txn-amount">Amount (₹)</Label>
                <Input
                  id="txn-amount"
                  type="number"
                  step="0.01"
                  {...form.register('amount')}
                />
                {form.formState.errors.amount && (
                  <p className="text-xs text-destructive">{form.formState.errors.amount.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="txn-date">Date</Label>
                <Input id="txn-date" type="date" {...form.register('occurredDate')} />
              </div>
            </div>

            {form.watch('type') === 'expense' && (
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={form.watch('category_id') ?? ''}
                  onValueChange={(val) => form.setValue('category_id', val)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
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
            )}

            <div className="space-y-1.5">
              <Label htmlFor="txn-notes">Notes (optional)</Label>
              <Input id="txn-notes" placeholder="Optional details" {...form.register('notes')} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createTransaction.isPending}>
                {createTransaction.isPending ? 'Saving...' : 'Save Transaction'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

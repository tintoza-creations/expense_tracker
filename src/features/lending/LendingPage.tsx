import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CheckCircle2,
  Clock,
  HandCoins,
  History,
  Pencil,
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
import { Switch } from '@/components/ui/switch';
import {
  useFinanceMutations,
  useLoanRepayments,
  useLoansData,
} from '@/hooks/useFinanceData';
import { formatINR } from '@/lib/currency';
import type { LoanStatus, PersonLoan } from '@/types/database';
import {
  formatLocalDate,
  formatLocalDateTime,
  localDateInputToUtcIso,
  toLocalDateInputValue,
} from '@/utils/dates';

const loanSchema = z.object({
  person_name: z.string().min(1, 'Person name is required').max(100),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  givenDate: z.string().min(1, 'Date given is required'),
  due_date: z.string().optional(),
  affects_balance: z.boolean(),
  notes: z.string().max(300).optional(),
});

const repaymentSchema = z.object({
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  returnedDate: z.string().min(1, 'Return date is required'),
  notes: z.string().max(300).optional(),
});

type LoanFormValues = z.infer<typeof loanSchema>;
type RepaymentFormValues = z.infer<typeof repaymentSchema>;

export function LendingPage() {
  const [statusFilter, setStatusFilter] = useState<'all' | LoanStatus>('all');
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PersonLoan | null>(null);
  const [repayLoan, setRepayLoan] = useState<PersonLoan | null>(null);
  const [historyLoan, setHistoryLoan] = useState<PersonLoan | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loansQuery = useLoansData();
  const repaymentsQuery = useLoanRepayments(historyLoan?.id ?? null);
  const { upsertLoan, deleteLoan, recordLoanRepayment, deleteLoanRepayment } = useFinanceMutations();

  const loanForm = useForm<LoanFormValues>({
    resolver: zodResolver(loanSchema),
    defaultValues: {
      person_name: '',
      amount: 0,
      givenDate: toLocalDateInputValue(),
      due_date: '',
      affects_balance: true,
      notes: '',
    },
  });

  const repaymentForm = useForm<RepaymentFormValues>({
    resolver: zodResolver(repaymentSchema),
    defaultValues: {
      amount: 0,
      returnedDate: toLocalDateInputValue(),
      notes: '',
    },
  });

  useEffect(() => {
    if (editing) {
      loanForm.reset({
        person_name: editing.person_name,
        amount: editing.amount,
        givenDate: toLocalDateInputValue(editing.given_at),
        due_date: editing.due_date ?? '',
        affects_balance: editing.affects_balance,
        notes: editing.notes ?? '',
      });
    } else if (dialogOpen) {
      loanForm.reset({
        person_name: '',
        amount: 0,
        givenDate: toLocalDateInputValue(),
        due_date: '',
        affects_balance: true,
        notes: '',
      });
    }
  }, [editing, dialogOpen, loanForm]);

  useEffect(() => {
    if (repayLoan) {
      const remaining = Math.max(0, repayLoan.amount - repayLoan.returned_amount);
      repaymentForm.reset({
        amount: remaining > 0 ? remaining : repayLoan.amount,
        returnedDate: toLocalDateInputValue(),
        notes: '',
      });
    }
  }, [repayLoan, repaymentForm]);

  const loans = loansQuery.data ?? [];

  const filteredLoans = useMemo(() => {
    return loans
      .filter((item) => (statusFilter === 'all' ? true : item.status === statusFilter))
      .filter((item) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          item.person_name.toLowerCase().includes(q) ||
          (item.notes ?? '').toLowerCase().includes(q)
        );
      });
  }, [loans, statusFilter, search]);

  const totals = useMemo(() => {
    let given = 0;
    let returned = 0;
    let pending = 0;
    let openCount = 0;

    for (const item of loans) {
      given += item.amount;
      returned += item.returned_amount;
      const rem = Math.max(0, item.amount - item.returned_amount);
      pending += rem;
      if (item.status !== 'returned') openCount += 1;
    }

    return { given, returned, pending, openCount };
  }, [loans]);

  if (loansQuery.isLoading) {
    return <LoadingState message="Loading money given records..." />;
  }

  if (loansQuery.error) {
    return (
      <ErrorState
        title="Could not load money given records"
        error={loansQuery.error}
        onRetry={() => loansQuery.refetch()}
      />
    );
  }

  const onSaveLoan = async (values: LoanFormValues) => {
    setBanner(null);
    const monthKey = values.givenDate.slice(0, 7);

    try {
      await upsertLoan.mutateAsync({
        id: editing?.id,
        person_name: values.person_name.trim(),
        amount: values.amount,
        month_key: monthKey,
        given_at: localDateInputToUtcIso(values.givenDate),
        due_date: values.due_date || null,
        affects_balance: values.affects_balance,
        notes: values.notes?.trim() || null,
      });
      setBanner({
        type: 'success',
        message: editing
          ? `Updated record for ${values.person_name}.`
          : `Recorded ${formatINR(values.amount)} given to ${values.person_name}.`,
      });
      setEditing(null);
      setDialogOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save record',
      });
    }
  };

  const onRecordRepayment = async (values: RepaymentFormValues) => {
    if (!repayLoan) return;
    setBanner(null);

    try {
      await recordLoanRepayment.mutateAsync({
        loanId: repayLoan.id,
        amount: values.amount,
        returnedAt: localDateInputToUtcIso(values.returnedDate),
        monthKey: values.returnedDate.slice(0, 7),
        notes: values.notes?.trim() || null,
      });
      setBanner({
        type: 'success',
        message: `Recorded ${formatINR(values.amount)} returned by ${repayLoan.person_name}.`,
      });
      setRepayLoan(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to record return',
      });
    }
  };

  const handleDeleteLoan = async (item: PersonLoan) => {
    setBanner(null);
    try {
      await deleteLoan.mutateAsync(item.id);
      setBanner({ type: 'success', message: `Deleted record for ${item.person_name}.` });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to delete record',
      });
    }
  };

  const handleReverseRepayment = async (repaymentId: string) => {
    setBanner(null);
    try {
      await deleteLoanRepayment.mutateAsync(repaymentId);
      await repaymentsQuery.refetch();
      setBanner({ type: 'success', message: 'Reversed return entry and updated balance.' });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to reverse return entry',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Money Given</h1>
          <p className="text-sm text-muted-foreground">
            Track amounts given to friends or family, partial returns & pending balances
          </p>
        </div>
        <Button onClick={() => setDialogOpen(true)}>
          <Plus className="h-4 w-4" />
          <span>Give Amount</span>
        </Button>
      </div>

      {banner && (
        <FeedbackBanner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="bg-gradient-to-br from-fuchsia-600 to-pink-600 text-white border-none">
          <CardHeader className="pb-2">
            <CardDescription className="text-fuchsia-100">Pending to Receive</CardDescription>
            <CardTitle className="text-2xl font-bold">{formatINR(totals.pending)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-fuchsia-100/90">
              {totals.openCount} open record(s) awaiting full return
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Given</CardDescription>
            <CardTitle className="text-2xl font-bold">{formatINR(totals.given)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">Across {loans.length} record(s)</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Returned</CardDescription>
            <CardTitle className="text-2xl font-bold text-emerald-700">
              {formatINR(totals.returned)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">Received back so far</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'partial', 'returned'] as const).map((status) => (
            <Button
              key={status}
              size="sm"
              variant={statusFilter === status ? 'default' : 'outline'}
              onClick={() => setStatusFilter(status)}
              className="capitalize"
            >
              {status}
            </Button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search person or notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {/* Records List */}
      {filteredLoans.length === 0 ? (
        <EmptyState
          icon={<HandCoins className="h-5 w-5" />}
          title="No money given records"
          description="Keep track whenever you lend or give money to someone and record repayments when returned."
          action={
            <Button size="sm" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Give Amount
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredLoans.map((item) => {
            const remaining = Math.max(0, item.amount - item.returned_amount);
            const pct =
              item.amount > 0
                ? Math.min(100, Math.round((item.returned_amount / item.amount) * 100))
                : 0;

            return (
              <Card key={item.id} className="transition-shadow hover:shadow-md">
                <CardContent className="p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-foreground">
                          {item.person_name}
                        </h3>
                        {item.status === 'returned' && (
                          <Badge variant="success">
                            <CheckCircle2 className="mr-1 h-3 w-3" /> Returned
                          </Badge>
                        )}
                        {item.status === 'partial' && (
                          <Badge variant="warning">
                            <Clock className="mr-1 h-3 w-3" /> Partial
                          </Badge>
                        )}
                        {item.status === 'pending' && <Badge variant="danger">Pending</Badge>}
                        {!item.affects_balance && (
                          <Badge variant="outline">Excluded from Balance</Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                        <span>Given: {formatINR(item.amount)}</span>
                        <span>
                          Returned:{' '}
                          <strong className="text-foreground">
                            {formatINR(item.returned_amount)}
                          </strong>
                        </span>
                        <span>
                          Pending:{' '}
                          <strong className="text-primary">{formatINR(remaining)}</strong>
                        </span>
                        <span>Given on: {formatLocalDateTime(item.given_at)}</span>
                        {item.due_date && (
                          <span>Expected return: {formatLocalDate(item.due_date)}</span>
                        )}
                      </div>

                      {item.notes && (
                        <p className="text-xs text-muted-foreground italic">{item.notes}</p>
                      )}

                      <Progress
                        value={pct}
                        className="h-2 max-w-md"
                        indicatorColor={item.status === 'returned' ? '#10b981' : '#c026d3'}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant={item.status === 'returned' ? 'outline' : 'default'}
                        onClick={() => setRepayLoan(item)}
                      >
                        <HandCoins className="h-3.5 w-3.5" />
                        <span>
                          {item.status === 'returned' ? 'Add Extra Return' : 'Mark Returned'}
                        </span>
                      </Button>

                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setHistoryLoan(item)}
                      >
                        <History className="h-3.5 w-3.5" />
                        <span>History</span>
                      </Button>

                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setEditing(item)}
                        aria-label={`Edit ${item.person_name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>

                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => handleDeleteLoan(item)}
                        aria-label={`Delete ${item.person_name}`}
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

      {/* Add / Edit Money Given Dialog */}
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
            <DialogTitle>{editing ? `Edit — ${editing.person_name}` : 'Give Amount'}</DialogTitle>
            <DialogDescription>
              Record money given to someone so you can track when they return it.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={loanForm.handleSubmit(onSaveLoan)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="loan-person">Person Name</Label>
              <Input
                id="loan-person"
                placeholder="e.g., Ramesh / Priya"
                {...loanForm.register('person_name')}
              />
              {loanForm.formState.errors.person_name && (
                <p className="text-xs text-destructive">
                  {loanForm.formState.errors.person_name.message}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="loan-amount">Amount (₹)</Label>
                <Input
                  id="loan-amount"
                  type="number"
                  step="0.01"
                  {...loanForm.register('amount')}
                />
                {loanForm.formState.errors.amount && (
                  <p className="text-xs text-destructive">
                    {loanForm.formState.errors.amount.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="loan-date">Date Given</Label>
                <Input id="loan-date" type="date" {...loanForm.register('givenDate')} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="loan-due">Expected Return Date (optional)</Label>
              <Input id="loan-due" type="date" {...loanForm.register('due_date')} />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-3">
              <div>
                <p className="text-sm font-medium">Include in Available Balance</p>
                <p className="text-xs text-muted-foreground">
                  Deducts from Available Balance until returned
                </p>
              </div>
              <Switch
                checked={loanForm.watch('affects_balance')}
                onCheckedChange={(v) => loanForm.setValue('affects_balance', v)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="loan-notes">Notes (optional)</Label>
              <Input
                id="loan-notes"
                placeholder="e.g., UPI transfer / Lunch split"
                {...loanForm.register('notes')}
              />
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
              <Button type="submit" disabled={upsertLoan.isPending}>
                {editing ? 'Save Changes' : 'Save Record'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Mark Returned / Partial Repayment Dialog */}
      <Dialog open={Boolean(repayLoan)} onOpenChange={(open) => !open && setRepayLoan(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Return — {repayLoan?.person_name}</DialogTitle>
            <DialogDescription>
              Given {formatINR(repayLoan?.amount)} · Returned so far{' '}
              {formatINR(repayLoan?.returned_amount)}. Supports full or partial return.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={repaymentForm.handleSubmit(onRecordRepayment)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rep-amount">Returned Amount (₹)</Label>
              <Input
                id="rep-amount"
                type="number"
                step="0.01"
                {...repaymentForm.register('amount')}
              />
              {repaymentForm.formState.errors.amount && (
                <p className="text-xs text-destructive">
                  {repaymentForm.formState.errors.amount.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rep-date">Return Date</Label>
              <Input id="rep-date" type="date" {...repaymentForm.register('returnedDate')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rep-notes">Notes (optional)</Label>
              <Input
                id="rep-notes"
                placeholder="e.g., GPay return"
                {...repaymentForm.register('notes')}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setRepayLoan(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={recordLoanRepayment.isPending}>
                {recordLoanRepayment.isPending ? 'Saving...' : 'Confirm Return'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Repayment History Dialog */}
      <Dialog open={Boolean(historyLoan)} onOpenChange={(open) => !open && setHistoryLoan(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Return History — {historyLoan?.person_name}</DialogTitle>
            <DialogDescription>
              Partial and full repayments received for this record
            </DialogDescription>
          </DialogHeader>

          {repaymentsQuery.isLoading ? (
            <LoadingState message="Loading return history..." />
          ) : (repaymentsQuery.data?.length ?? 0) === 0 ? (
            <EmptyState
              title="No returns recorded yet"
              description="Use Mark Returned when they pay back part or all of the amount."
            />
          ) : (
            <div className="divide-y divide-border">
              {repaymentsQuery.data?.map((rep) => (
                <div key={rep.id} className="flex items-center justify-between py-3 gap-3">
                  <div>
                    <p className="text-sm font-semibold">{formatINR(rep.amount)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatLocalDateTime(rep.returned_at)}
                    </p>
                    {rep.notes && (
                      <p className="text-xs text-muted-foreground italic mt-0.5">{rep.notes}</p>
                    )}
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => handleReverseRepayment(rep.id)}
                    title="Reverse return entry"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

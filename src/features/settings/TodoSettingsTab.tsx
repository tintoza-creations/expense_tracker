import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, ListTodo, Plus, Trash2 } from 'lucide-react';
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
  useCategoriesQuery,
  useFinanceMutations,
  useMonthlyPlanData,
  useTodoItemsQuery,
} from '@/hooks/useFinanceData';
import { formatINR } from '@/lib/currency';
import type { TodoItem } from '@/types/database';
import {
  formatLocalDateTime,
  getCurrentMonthKey,
  localDateInputToUtcIso,
  toLocalDateInputValue,
} from '@/utils/dates';

const NEW_EXPENSE_OPTION = '__new__';

const createTodoSchema = z.object({
  name: z.string().min(1, 'Item name is required').max(120),
});

const completeTodoSchema = z.object({
  spentMoney: z.boolean(),
  amount: z.coerce.number().min(0, 'Amount cannot be negative'),
  targetMonthlyExpenseId: z.string(),
  category_id: z.string().optional(),
  spentDate: z.string().min(1, 'Date is required'),
  notes: z.string().max(300).optional(),
});

type CreateTodoValues = z.infer<typeof createTodoSchema>;
type CompleteTodoValues = z.infer<typeof completeTodoSchema>;

export function TodoSettingsTab() {
  const todoQuery = useTodoItemsQuery();
  const categoriesQuery = useCategoriesQuery();
  const { createTodoItem, completeTodoItem, reopenTodoItem, deleteTodoItem } =
    useFinanceMutations();

  const [completingItem, setCompletingItem] = useState<TodoItem | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const createForm = useForm<CreateTodoValues>({
    resolver: zodResolver(createTodoSchema),
    defaultValues: { name: '' },
  });

  const completeForm = useForm<CompleteTodoValues>({
    resolver: zodResolver(completeTodoSchema),
    defaultValues: {
      spentMoney: true,
      amount: 0,
      targetMonthlyExpenseId: NEW_EXPENSE_OPTION,
      category_id: '',
      spentDate: toLocalDateInputValue(),
      notes: '',
    },
  });

  const watchedSpentDate = completeForm.watch('spentDate');
  const activeMonthKey = watchedSpentDate ? watchedSpentDate.slice(0, 7) : getCurrentMonthKey();
  const monthlyPlanQuery = useMonthlyPlanData(activeMonthKey);

  useEffect(() => {
    if (completingItem) {
      const defaultCatId = categoriesQuery.data?.[0]?.id ?? '';
      completeForm.reset({
        spentMoney: true,
        amount: 0,
        targetMonthlyExpenseId: NEW_EXPENSE_OPTION,
        category_id: defaultCatId,
        spentDate: toLocalDateInputValue(),
        notes: '',
      });
    }
  }, [completingItem, categoriesQuery.data, completeForm]);

  if (todoQuery.isLoading) return <LoadingState message="Loading To Do list..." />;
  if (todoQuery.error) return <ErrorState error={todoQuery.error} onRetry={() => todoQuery.refetch()} />;

  const items = todoQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const monthExpenses = monthlyPlanQuery.data?.monthlyExpenses ?? [];

  const spentMoney = completeForm.watch('spentMoney');
  const selectedTargetId = completeForm.watch('targetMonthlyExpenseId');
  const isMappingExisting = selectedTargetId !== NEW_EXPENSE_OPTION;

  const onCreateItem = async (values: CreateTodoValues) => {
    setBanner(null);
    try {
      await createTodoItem.mutateAsync(values.name.trim());
      createForm.reset({ name: '' });
      setBanner({ type: 'success', message: `Added "${values.name.trim()}" to To Do list.` });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to create item',
      });
    }
  };

  const handleToggleCheckbox = async (item: TodoItem) => {
    setBanner(null);
    if (!item.is_completed) {
      setCompletingItem(item);
      return;
    }

    try {
      await reopenTodoItem.mutateAsync(item.id);
      setBanner({
        type: 'success',
        message: item.monthly_expense_id
          ? `Reopened "${item.name}" and reversed its linked monthly expense payment.`
          : `Marked "${item.name}" as pending again.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not reopen item',
      });
    }
  };

  const onConfirmComplete = async (values: CompleteTodoValues) => {
    if (!completingItem) return;
    setBanner(null);

    if (values.spentMoney && values.amount <= 0) {
      completeForm.setError('amount', { message: 'Enter an amount greater than 0' });
      return;
    }

    const spentAmount = values.spentMoney ? values.amount : 0;
    const monthKey = values.spentDate.slice(0, 7);
    const targetExpense =
      values.spentMoney && values.targetMonthlyExpenseId !== NEW_EXPENSE_OPTION
        ? monthExpenses.find((e) => e.id === values.targetMonthlyExpenseId)
        : undefined;

    try {
      await completeTodoItem.mutateAsync({
        todoId: completingItem.id,
        spentAmount,
        categoryId: values.spentMoney ? values.category_id || null : null,
        monthKey,
        occurredAt: localDateInputToUtcIso(values.spentDate),
        notes: values.notes?.trim() || null,
        targetMonthlyExpenseId: targetExpense?.id ?? null,
      });
      setBanner({
        type: 'success',
        message:
          spentAmount > 0
            ? targetExpense
              ? `Completed "${completingItem.name}" and mapped ${formatINR(spentAmount)} to "${targetExpense.title}" (${monthKey}).`
              : `Completed "${completingItem.name}" and added ${formatINR(spentAmount)} to ${monthKey} Monthly Expense.`
            : `Marked "${completingItem.name}" as completed.`,
      });
      setCompletingItem(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to complete item',
      });
    }
  };

  const handleDelete = async (item: TodoItem) => {
    setBanner(null);
    try {
      await deleteTodoItem.mutateAsync(item.id);
      setBanner({ type: 'success', message: `Deleted "${item.name}".` });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to delete item',
      });
    }
  };

  return (
    <div className="space-y-4">
      {banner && (
        <FeedbackBanner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      )}

      {/* Simple Name -> Create Form */}
      <Card>
        <CardHeader>
          <CardTitle>To Do List</CardTitle>
          <CardDescription>
            Create tasks by name. Checking an item as completed lets you log spending as a new expense or map it to an existing Monthly Expense.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={createForm.handleSubmit(onCreateItem)}
            className="flex flex-col gap-3 sm:flex-row sm:items-start"
          >
            <div className="flex-1 space-y-1">
              <Label htmlFor="todo-name" className="sr-only">
                Item Name
              </Label>
              <Input
                id="todo-name"
                placeholder="Enter task name (e.g., Bought Dress, Bike Service)"
                {...createForm.register('name')}
              />
              {createForm.formState.errors.name && (
                <p className="text-xs text-destructive">
                  {createForm.formState.errors.name.message}
                </p>
              )}
            </div>

            <Button type="submit" disabled={createTodoItem.isPending}>
              <Plus className="h-4 w-4" />
              <span>{createTodoItem.isPending ? 'Adding...' : 'Create Item'}</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* To Do Items List */}
      <Card>
        <CardContent className="p-0">
          {items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<ListTodo className="h-5 w-5" />}
                title="No To Do items yet"
                description="Add a task name above, then check it off when done to optionally map or log its expense."
              />
            </div>
          ) : (
            <div className="divide-y divide-border">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={item.is_completed}
                      aria-label={`Mark ${item.name} as ${item.is_completed ? 'pending' : 'completed'}`}
                      onClick={() => handleToggleCheckbox(item)}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                        item.is_completed
                          ? 'border-primary bg-primary text-white'
                          : 'border-input bg-white hover:border-primary'
                      }`}
                    >
                      {item.is_completed && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={`text-sm font-medium ${
                            item.is_completed
                              ? 'line-through text-muted-foreground'
                              : 'text-foreground'
                          }`}
                        >
                          {item.name}
                        </p>
                        {item.is_completed && <Badge variant="success">Completed</Badge>}
                        {item.spent_amount && item.spent_amount > 0 && (
                          <Badge variant="primary">
                            Spent {formatINR(item.spent_amount)}
                            {!item.created_new_expense && item.monthly_expenses
                              ? ` · Mapped to ${item.monthly_expenses.title}`
                              : ' · Added to Monthly Expense'}
                          </Badge>
                        )}
                        {item.expense_categories && (
                          <Badge variant="outline">{item.expense_categories.name}</Badge>
                        )}
                      </div>
                      {item.completed_at && (
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Completed on {formatLocalDateTime(item.completed_at)}
                          {item.notes ? ` · ${item.notes}` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <Button
                    size="icon"
                    variant="ghost"
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() => handleDelete(item)}
                    aria-label={`Delete ${item.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Complete To Do & Map/Log Spending Modal */}
      <Dialog
        open={Boolean(completingItem)}
        onOpenChange={(open) => !open && setCompletingItem(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Complete — {completingItem?.name}</DialogTitle>
            <DialogDescription>
              Log spent money against an existing Monthly Expense (e.g. Personal Expense) or add it as a new item.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={completeForm.handleSubmit(onConfirmComplete)} className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-border p-3">
              <div>
                <p className="text-sm font-medium">Spent money for this task</p>
                <p className="text-xs text-muted-foreground">
                  Updates Monthly Plan & Transactions
                </p>
              </div>
              <Switch
                checked={spentMoney}
                onCheckedChange={(v) => completeForm.setValue('spentMoney', v)}
              />
            </div>

            {spentMoney && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="todo-amount">Spent Amount (₹)</Label>
                    <Input
                      id="todo-amount"
                      type="number"
                      step="0.01"
                      {...completeForm.register('amount')}
                    />
                    {completeForm.formState.errors.amount && (
                      <p className="text-xs text-destructive">
                        {completeForm.formState.errors.amount.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="todo-date">Date</Label>
                    <Input
                      id="todo-date"
                      type="date"
                      {...completeForm.register('spentDate')}
                      onChange={(e) => {
                        completeForm.setValue('spentDate', e.target.value);
                        completeForm.setValue('targetMonthlyExpenseId', NEW_EXPENSE_OPTION);
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Use from existing Monthly Expense ({activeMonthKey})</Label>
                  <Select
                    value={selectedTargetId}
                    onValueChange={(val) =>
                      completeForm.setValue('targetMonthlyExpenseId', val)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose existing expense or add new" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NEW_EXPENSE_OPTION}>
                        + Add as new Monthly Expense
                      </SelectItem>
                      {monthExpenses.map((exp) => {
                        const remaining = Math.max(0, exp.planned_amount - exp.paid_amount);
                        return (
                          <SelectItem key={exp.id} value={exp.id}>
                            {exp.title} ({exp.category_name} · Remaining {formatINR(remaining)} of{' '}
                            {formatINR(exp.planned_amount)})
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    {isMappingExisting
                      ? 'This amount will be recorded as a payment on the selected Monthly Expense item.'
                      : 'Creates a new paid expense item in Monthly Plan for this month.'}
                  </p>
                </div>

                {!isMappingExisting && (
                  <div className="space-y-1.5">
                    <Label>Category</Label>
                    <Select
                      value={completeForm.watch('category_id') ?? ''}
                      onValueChange={(val) => completeForm.setValue('category_id', val)}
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
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="todo-notes">Notes (optional)</Label>
                  <Input
                    id="todo-notes"
                    placeholder="Optional note"
                    {...completeForm.register('notes')}
                  />
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCompletingItem(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={completeTodoItem.isPending}>
                {completeTodoItem.isPending
                  ? 'Saving...'
                  : !spentMoney
                    ? 'Mark Completed'
                    : isMappingExisting
                      ? 'Complete & Map Expense'
                      : 'Complete & Add Expense'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

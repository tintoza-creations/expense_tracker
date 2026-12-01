import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Info, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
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
  useRecurringExpensesQuery,
} from '@/hooks/useFinanceData';
import { formatINR } from '@/lib/currency';
import type { RecurringExpense } from '@/types/database';

const recurringSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  amount: z.coerce.number().min(0, 'Amount cannot be negative'),
  category_id: z.string().min(1, 'Category is required'),
  due_day: z.coerce.number().int().min(1).max(31),
  is_active: z.boolean(),
  notes: z.string().max(300).optional(),
});

type RecurringFormValues = z.infer<typeof recurringSchema>;

export function RecurringExpensesTab() {
  const recurringQuery = useRecurringExpensesQuery();
  const categoriesQuery = useCategoriesQuery();
  const { upsertRecurringExpense, deleteRecurringExpense } = useFinanceMutations();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringExpense | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const form = useForm<RecurringFormValues>({
    resolver: zodResolver(recurringSchema),
    defaultValues: {
      name: '',
      amount: 0,
      category_id: '',
      due_day: 5,
      is_active: true,
      notes: '',
    },
  });

  useEffect(() => {
    if (editing) {
      form.reset({
        name: editing.name,
        amount: editing.amount,
        category_id: editing.category_id ?? '',
        due_day: editing.due_day,
        is_active: editing.is_active,
        notes: editing.notes ?? '',
      });
    } else if (dialogOpen) {
      form.reset({
        name: '',
        amount: 0,
        category_id: categoriesQuery.data?.[0]?.id ?? '',
        due_day: 5,
        is_active: true,
        notes: '',
      });
    }
  }, [editing, dialogOpen, categoriesQuery.data, form]);

  if (recurringQuery.isLoading) return <LoadingState message="Loading recurring templates..." />;
  if (recurringQuery.error) {
    return <ErrorState error={recurringQuery.error} onRetry={() => recurringQuery.refetch()} />;
  }

  const templates = recurringQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];

  const onSubmit = async (values: RecurringFormValues) => {
    setBanner(null);
    try {
      await upsertRecurringExpense.mutateAsync({
        id: editing?.id,
        name: values.name.trim(),
        amount: values.amount,
        category_id: values.category_id || null,
        due_day: values.due_day,
        is_active: values.is_active,
        notes: values.notes?.trim() || null,
      });
      setBanner({
        type: 'success',
        message: editing
          ? `Updated template "${values.name}". Past monthly records remain unchanged.`
          : `Added recurring template "${values.name}".`,
      });
      setEditing(null);
      setDialogOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save recurring template',
      });
    }
  };

  const handleDeleteTemplate = async (tpl: RecurringExpense) => {
    setBanner(null);
    const mappedMonths = tpl.mapped_months ?? [];
    if (mappedMonths.length > 0) {
      setBanner({
        type: 'error',
        message: `"${tpl.name}" is mapped to monthly plan(s): ${mappedMonths.join(', ')}. Toggle it off to pause for future months instead of deleting.`,
      });
      return;
    }

    try {
      await deleteRecurringExpense.mutateAsync(tpl.id);
      setBanner({
        type: 'success',
        message: `Deleted unused template "${tpl.name}".`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not delete recurring template',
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

      <div className="flex items-start gap-2.5 rounded-xl border border-fuchsia-200 bg-fuchsia-50/70 p-3.5 text-xs text-muted-foreground">
        <Info className="h-4 w-4 shrink-0 text-primary mt-0.5" />
        <span>
          Templates mapped to any month cannot be deleted (pause them instead to skip future months).
          Only templates that have not been mapped to any month can be deleted.
        </span>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Recurring Monthly Expense Templates</CardTitle>
            <CardDescription>
              Automatically copied into each month&apos;s checklist without duplicates
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>Add Template</span>
          </Button>
        </CardHeader>
        <CardContent>
          {templates.length === 0 ? (
            <EmptyState
              title="No recurring expense templates"
              description="Add fixed monthly expenses like PG Rent, Travel, Dance Class, or Food."
            />
          ) : (
            <div className="divide-y divide-border">
              {templates.map((tpl) => {
                const mappedMonths = tpl.mapped_months ?? [];
                const isMapped = mappedMonths.length > 0;

                return (
                  <div
                    key={tpl.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{
                            backgroundColor: tpl.expense_categories?.color ?? '#c026d3',
                          }}
                        />
                        <p className="text-sm font-semibold">{tpl.name}</p>
                        <Badge variant="outline">
                          {tpl.expense_categories?.name ?? 'Uncategorized'}
                        </Badge>
                        <Badge variant="default">Due day {tpl.due_day}</Badge>
                        {isMapped && (
                          <Badge variant="success">
                            Mapped ({mappedMonths.length}{' '}
                            {mappedMonths.length === 1 ? 'month' : 'months'})
                          </Badge>
                        )}
                        {!tpl.is_active && <Badge variant="warning">Paused</Badge>}
                      </div>
                      {isMapped && (
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Used in: {mappedMonths.join(', ')} (protected from deletion)
                        </p>
                      )}
                      {tpl.notes && (
                        <p className="text-xs text-muted-foreground mt-0.5">{tpl.notes}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold">{formatINR(tpl.amount)}</span>
                      <Switch
                        checked={tpl.is_active}
                        onCheckedChange={(checked) =>
                          upsertRecurringExpense.mutate({
                            id: tpl.id,
                            name: tpl.name,
                            amount: tpl.amount,
                            category_id: tpl.category_id,
                            due_day: tpl.due_day,
                            is_active: checked,
                            notes: tpl.notes,
                          })
                        }
                        aria-label={`Toggle ${tpl.name}`}
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setEditing(tpl)}
                        aria-label={`Edit ${tpl.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={isMapped || deleteRecurringExpense.isPending}
                        className={
                          isMapped
                            ? 'text-muted-foreground/40 cursor-not-allowed'
                            : 'text-muted-foreground hover:text-destructive'
                        }
                        onClick={() => handleDeleteTemplate(tpl)}
                        title={
                          isMapped
                            ? `Mapped to ${mappedMonths.join(', ')} — cannot delete`
                            : `Delete ${tpl.name}`
                        }
                        aria-label={`Delete ${tpl.name}`}
                      >
                        {isMapped ? <Lock className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>
                );
              })}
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
            <DialogTitle>
              {editing ? 'Edit Recurring Template' : 'Add Recurring Expense Template'}
            </DialogTitle>
            <DialogDescription>
              Templates are snapshotted at the start of each month.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rec-name">Expense Name</Label>
              <Input id="rec-name" placeholder="e.g., PG Rent" {...form.register('name')} />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="rec-amount">Default Amount (₹)</Label>
                <Input id="rec-amount" type="number" step="0.01" {...form.register('amount')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rec-day">Due Day of Month (1–31)</Label>
                <Input id="rec-day" type="number" min={1} max={31} {...form.register('due_day')} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select
                value={form.watch('category_id')}
                onValueChange={(val) => form.setValue('category_id', val)}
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

            <div className="space-y-1.5">
              <Label htmlFor="rec-notes">Notes (optional)</Label>
              <Input id="rec-notes" {...form.register('notes')} />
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
              <Button type="submit" disabled={upsertRecurringExpense.isPending}>
                Save Template
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

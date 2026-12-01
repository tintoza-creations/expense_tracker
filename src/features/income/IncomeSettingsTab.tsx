import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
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
import { useFinanceMutations, useIncomeSourcesQuery } from '@/hooks/useFinanceData';
import { formatINR } from '@/lib/currency';
import type { IncomeSource } from '@/types/database';

const incomeSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  amount: z.coerce.number().min(0, 'Amount cannot be negative'),
  frequency: z.enum(['monthly', 'one_time']),
  is_salary: z.boolean(),
  is_active: z.boolean(),
  notes: z.string().max(300).optional(),
});

type IncomeFormValues = z.infer<typeof incomeSchema>;

export function IncomeSettingsTab() {
  const query = useIncomeSourcesQuery();
  const { upsertIncomeSource, deleteIncomeSource } = useFinanceMutations();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<IncomeSource | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const form = useForm<IncomeFormValues>({
    resolver: zodResolver(incomeSchema),
    defaultValues: {
      name: '',
      amount: 25000,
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

  if (query.isLoading) return <LoadingState message="Loading salary & income sources..." />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;

  const sources = query.data ?? [];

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

  return (
    <div className="space-y-4">
      {banner && (
        <FeedbackBanner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Salary & Income Templates</CardTitle>
            <CardDescription>
              Active monthly income sources are copied into newly opened months as planned income.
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
              description="Add your monthly salary or side income template."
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
              Configure your salary or additional recurring income template.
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

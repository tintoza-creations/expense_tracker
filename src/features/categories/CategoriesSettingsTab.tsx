import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Trash2 } from 'lucide-react';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
} from '@/components/common/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCategoriesQuery, useFinanceMutations } from '@/hooks/useFinanceData';

const categorySchema = z.object({
  name: z.string().min(1, 'Category name is required').max(50),
  color: z.string().min(4),
});

type CategoryFormValues = z.infer<typeof categorySchema>;

const PALETTE = [
  '#c026d3',
  '#db2777',
  '#9333ea',
  '#e11d48',
  '#7c3aed',
  '#ec4899',
  '#10b981',
  '#f59e0b',
];

export function CategoriesSettingsTab() {
  const query = useCategoriesQuery();
  const { createCategory, deleteCategory } = useFinanceMutations();
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: '', color: '#c026d3' },
  });

  if (query.isLoading) return <LoadingState message="Loading categories..." />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;

  const categories = query.data ?? [];

  const onSubmit = async (values: CategoryFormValues) => {
    setBanner(null);
    try {
      await createCategory.mutateAsync({
        name: values.name.trim(),
        color: values.color,
        icon: 'tag',
      });
      form.reset({ name: '', color: '#c026d3' });
      setBanner({ type: 'success', message: `Category "${values.name}" added.` });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to create category',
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
        <CardHeader>
          <CardTitle>Add Expense Category</CardTitle>
          <CardDescription>Organize recurring expenses and transaction breakdowns</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="cat-name">Category Name</Label>
              <Input id="cat-name" placeholder="e.g., Subscriptions" {...form.register('name')} />
            </div>

            <div className="space-y-1.5">
              <Label>Color</Label>
              <div className="flex items-center gap-1.5 h-10">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => form.setValue('color', c)}
                    className={`h-6 w-6 rounded-full border-2 cursor-pointer ${
                      form.watch('color') === c ? 'border-foreground scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Select color ${c}`}
                  />
                ))}
              </div>
            </div>

            <Button type="submit" disabled={createCategory.isPending}>
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your Categories</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span className="text-sm font-medium">{cat.name}</span>
                  {cat.is_default && <Badge variant="outline">Default</Badge>}
                </div>

                {!cat.is_default && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={() => deleteCategory.mutateAsync(cat.id)}
                    aria-label={`Delete ${cat.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

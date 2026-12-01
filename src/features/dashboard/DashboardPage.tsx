import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  PiggyBank,
  PlusCircle,
  Wallet,
} from 'lucide-react';
import {
  CategoryBreakdownChart,
  IncomeVsExpenseChart,
  MonthlySavingsTrendChart,
} from '@/components/charts/FinanceCharts';
import { MonthSelector } from '@/components/common/MonthSelector';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
} from '@/components/common/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  useFinanceMutations,
  useMonthlyPlanData,
  useTrendData,
} from '@/hooks/useFinanceData';
import {
  buildMonthlyTrends,
  calculateCategoryBreakdown,
  calculateMonthlySummary,
} from '@/lib/calculations';
import { formatINR } from '@/lib/currency';
import { formatLocalDate, getCurrentMonthKey } from '@/utils/dates';

export function DashboardPage() {
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const planQuery = useMonthlyPlanData(monthKey);
  const trendQuery = useTrendData(monthKey, 6);
  const { createTransaction } = useFinanceMutations();

  if (planQuery.isLoading) {
    return <LoadingState message="Loading your dashboard..." />;
  }

  if (planQuery.error || !planQuery.data) {
    return (
      <ErrorState
        title="Could not load dashboard"
        error={planQuery.error}
        onRetry={() => planQuery.refetch()}
      />
    );
  }

  const { budget, monthlyExpenses, transactions, savingsContributions } = planQuery.data;
  const summary = calculateMonthlySummary({
    budget,
    monthlyExpenses,
    transactions,
    savingsContributions,
  });

  const categoryBreakdown = calculateCategoryBreakdown(monthlyExpenses, transactions);
  const trends = trendQuery.data
    ? buildMonthlyTrends(
        trendQuery.data.monthKeys,
        trendQuery.data.transactions,
        trendQuery.data.contributions
      )
    : [];

  const pendingItems = monthlyExpenses.filter((item) => item.status !== 'paid');
  const salaryDifference = Math.max(0, summary.plannedIncome - summary.totalIncome);

  const handleRecordPlannedSalary = async () => {
    setBanner(null);
    const amountToLog = salaryDifference > 0 ? salaryDifference : summary.plannedIncome;
    if (amountToLog <= 0) return;

    try {
      await createTransaction.mutateAsync({
        month_key: monthKey,
        type: 'income',
        title: 'Monthly Salary',
        amount: amountToLog,
        category_name: 'Salary',
        occurred_at: new Date().toISOString(),
        notes: 'Logged from planned monthly salary',
      });
      setBanner({
        type: 'success',
        message: `Recorded ${formatINR(amountToLog)} salary income for ${monthKey}.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to record salary',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Financial Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Live overview of received income, actual payments, savings & pending bills
          </p>
        </div>
        <MonthSelector monthKey={monthKey} onChange={setMonthKey} />
      </div>

      {banner && (
        <FeedbackBanner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      )}

      {salaryDifference > 0 && (
        <Card className="border-fuchsia-300 bg-gradient-to-r from-fuchsia-50 via-white to-pink-50">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-foreground">
                Expected monthly income: {formatINR(summary.plannedIncome)}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.totalIncome === 0
                  ? 'Mark your salary as received once credited so your Available Balance updates accurately.'
                  : `Remaining planned income to receive: ${formatINR(salaryDifference)}.`}
              </p>
            </div>
            <Button
              size="sm"
              onClick={handleRecordPlannedSalary}
              disabled={createTransaction.isPending}
            >
              <PlusCircle className="h-4 w-4" />
              <span>
                {createTransaction.isPending
                  ? 'Recording...'
                  : `Record ${formatINR(salaryDifference)} Received`}
              </span>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Key Financial Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Card className="bg-gradient-to-br from-fuchsia-600 via-fuchsia-600 to-pink-600 text-white border-none shadow-md shadow-fuchsia-500/25">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription className="text-fuchsia-100">Available Balance</CardDescription>
              <Wallet className="h-4 w-4 text-fuchsia-100" />
            </div>
            <CardTitle className="text-2xl font-bold tracking-tight">
              {formatINR(summary.availableBalance)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-fuchsia-100/90">
              Income − Actual Expenses − Savings
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Total Monthly Income</CardDescription>
              <ArrowUpRight className="h-4 w-4 text-emerald-600" />
            </div>
            <CardTitle className="text-xl font-bold">{formatINR(summary.totalIncome)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-muted-foreground">
              Planned: {formatINR(summary.plannedIncome)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Actual Expenses</CardDescription>
              <ArrowDownRight className="h-4 w-4 text-rose-600" />
            </div>
            <CardTitle className="text-xl font-bold">{formatINR(summary.actualExpenses)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-muted-foreground">
              Planned total: {formatINR(summary.totalPlannedExpenses)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Total Savings</CardDescription>
              <PiggyBank className="h-4 w-4 text-primary" />
            </div>
            <CardTitle className="text-xl font-bold">{formatINR(summary.totalSavings)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-muted-foreground">
              {savingsContributions.length} deposit(s) this month
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Pending Payments</CardDescription>
              <Clock className="h-4 w-4 text-amber-600" />
            </div>
            <CardTitle className="text-xl font-bold">
              {formatINR(summary.pendingExpenses)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-muted-foreground">
              {summary.pendingCount + summary.partialCount} unpaid / partial items
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <CategoryBreakdownChart data={categoryBreakdown} />
        <IncomeVsExpenseChart data={trends} />
      </div>

      <MonthlySavingsTrendChart data={trends} />

      {/* Pending Bills Preview */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Pending Monthly Payments</CardTitle>
            <CardDescription>
              Checklist items awaiting full payment for this month
            </CardDescription>
          </div>
          <Button variant="secondary" size="sm" asChild>
            <Link to="/monthly-plan">Open Monthly Plan</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {pendingItems.length === 0 ? (
            <div className="flex items-center gap-2.5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <span>All planned monthly expenses for {monthKey} are paid!</span>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {pendingItems.slice(0, 5).map((item) => {
                const remaining = Math.max(0, item.planned_amount - item.paid_amount);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between py-3 first:pt-0 last:pb-0 gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.category_color }}
                        />
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <Badge variant={item.status === 'partial' ? 'warning' : 'outline'}>
                          {item.status === 'partial' ? 'Partial' : 'Pending'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {item.category_name} · Due {formatLocalDate(item.due_date)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold">{formatINR(remaining)}</p>
                      <p className="text-[11px] text-muted-foreground">
                        of {formatINR(item.planned_amount)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

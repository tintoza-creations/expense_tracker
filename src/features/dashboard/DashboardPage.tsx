import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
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
  useDashboardPeriodData,
  useFinanceMutations,
  useTrendData,
} from '@/hooks/useFinanceData';
import {
  buildMonthlyTrends,
  calculateCategoryBreakdown,
  calculateMonthlySummary,
  calculatePeriodPlannedIncome,
  collectDistinctMonthKeys,
  getActiveMonthlyIncomeTotal,
} from '@/lib/calculations';
import { formatINR } from '@/lib/currency';
import type { DashboardPeriod } from '@/services/financeService';
import {
  formatLocalDate,
  formatMonthLabel,
  getCurrentMonthKey,
  getCurrentYear,
  getYearMonthKeys,
} from '@/utils/dates';

function YearSelector({ year, onChange }: { year: string; onChange: (next: string) => void }) {
  const currentYear = getCurrentYear();
  const numericYear = Number(year);

  return (
    <div className="flex items-center gap-1.5 rounded-xl border border-border bg-white p-1 shadow-xs">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        onClick={() => onChange(String(numericYear - 1))}
        aria-label="Previous year"
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>

      <div className="flex items-center gap-1.5 px-2 text-sm font-semibold text-foreground min-w-[90px] justify-center">
        <Calendar className="h-3.5 w-3.5 text-primary" />
        <span>{year}</span>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        onClick={() => onChange(String(numericYear + 1))}
        aria-label="Next year"
      >
        <ChevronRight className="h-4 w-4" />
      </Button>

      {year !== currentYear && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-8 px-2.5 text-xs"
          onClick={() => onChange(currentYear)}
        >
          This Year
        </Button>
      )}
    </div>
  );
}

export function DashboardPage() {
  const currentMonthKey = getCurrentMonthKey();
  const [period, setPeriod] = useState<DashboardPeriod>('monthly');
  const [monthKey, setMonthKey] = useState(currentMonthKey);
  const [year, setYear] = useState(getCurrentYear);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const periodQuery = useDashboardPeriodData(period, monthKey, year);
  const trendQuery = useTrendData(monthKey, 6);
  const { createTransaction } = useFinanceMutations();

  const periodData = periodQuery.data;

  const summary = useMemo(() => {
    if (!periodData) return null;
    const {
      budgets,
      monthlyExpenses,
      transactions,
      savingsContributions,
      incomeSources,
      loans,
      loanRepayments,
    } = periodData;

    const liveMonthlyIncome = getActiveMonthlyIncomeTotal(incomeSources);
    let plannedIncome = 0;

    if (period === 'monthly') {
      const budget = budgets[0] ?? null;
      plannedIncome =
        monthKey >= currentMonthKey
          ? liveMonthlyIncome
          : (budget?.planned_income ?? liveMonthlyIncome);
    } else {
      plannedIncome = calculatePeriodPlannedIncome({
        budgets,
        incomeSources,
        currentMonthKey,
      });
    }

    return calculateMonthlySummary({
      budget: budgets[0] ?? null,
      monthlyExpenses,
      transactions,
      savingsContributions,
      loans,
      loanRepayments,
      plannedIncomeOverride: plannedIncome,
    });
  }, [periodData, period, monthKey, currentMonthKey]);

  const trends = useMemo(() => {
    if (!periodData) return [];
    if (period === 'monthly') {
      return trendQuery.data
        ? buildMonthlyTrends(
            trendQuery.data.monthKeys,
            trendQuery.data.transactions,
            trendQuery.data.contributions
          )
        : [];
    }
    if (period === 'yearly') {
      return buildMonthlyTrends(
        getYearMonthKeys(year),
        periodData.transactions,
        periodData.savingsContributions
      );
    }
    const allKeys = collectDistinctMonthKeys(
      periodData.transactions,
      periodData.savingsContributions,
      periodData.budgets,
      currentMonthKey
    );
    return buildMonthlyTrends(
      allKeys,
      periodData.transactions,
      periodData.savingsContributions
    );
  }, [period, periodData, trendQuery.data, year, currentMonthKey]);

  if (periodQuery.isLoading) {
    return <LoadingState message="Loading your dashboard..." />;
  }

  if (periodQuery.error || !periodData || !summary) {
    return (
      <ErrorState
        title="Could not load dashboard"
        error={periodQuery.error}
        onRetry={() => periodQuery.refetch()}
      />
    );
  }

  const { monthlyExpenses, transactions, savingsContributions, incomeSources } = periodData;
  const categoryBreakdown = calculateCategoryBreakdown(monthlyExpenses, transactions);
  const pendingItems = monthlyExpenses.filter((item) => item.status !== 'paid');

  const activeMonthlySources = incomeSources.filter(
    (src) => src.is_active && src.frequency === 'monthly' && src.amount > 0
  );
  const uncreditedMonthlySources =
    period === 'monthly'
      ? activeMonthlySources.filter(
          (src) =>
            !transactions.some(
              (t) =>
                t.type === 'income' &&
                (t.income_source_id === src.id || (!t.income_source_id && t.title === src.name))
            )
        )
      : [];

  const periodScopeLabel =
    period === 'monthly'
      ? formatMonthLabel(monthKey)
      : period === 'yearly'
        ? `Year ${year}`
        : 'All Time';

  const incomeLabel =
    period === 'monthly'
      ? 'Monthly Income'
      : period === 'yearly'
        ? 'Yearly Income'
        : 'Total Income';

  const handleCreditSource = async (src: (typeof activeMonthlySources)[number]) => {
    setBanner(null);
    try {
      await createTransaction.mutateAsync({
        month_key: monthKey,
        type: 'income',
        title: src.name,
        amount: src.amount,
        category_name: 'Income',
        income_source_id: src.id,
        occurred_at: new Date().toISOString(),
        notes: `Credited for ${formatMonthLabel(monthKey)}`,
      });
      setBanner({
        type: 'success',
        message: `Credited ${formatINR(src.amount)} (${src.name}) for ${formatMonthLabel(monthKey)}.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to credit income',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Financial Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Live database overview ({periodScopeLabel}) of income, expenses, savings & pending bills
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* All / Yearly / Monthly Filter */}
          <div
            role="group"
            aria-label="Dashboard period filter"
            className="inline-flex rounded-xl border border-border bg-white p-1 shadow-xs"
          >
            {(['all', 'yearly', 'monthly'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPeriod(mode)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-all cursor-pointer ${
                  period === mode
                    ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {period === 'monthly' && <MonthSelector monthKey={monthKey} onChange={setMonthKey} />}
          {period === 'yearly' && <YearSelector year={year} onChange={setYear} />}
          {period === 'all' && (
            <Badge variant="default" className="h-9 px-3 text-xs font-semibold">
              All Recorded Data
            </Badge>
          )}
        </div>
      </div>

      {banner && (
        <FeedbackBanner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      )}

      {period === 'monthly' && uncreditedMonthlySources.length > 0 && (
        <Card className="border-fuchsia-300 bg-gradient-to-r from-fuchsia-50 via-white to-pink-50">
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Pending Monthly Income Credits ({formatMonthLabel(monthKey)})
                </p>
                <p className="text-xs text-muted-foreground">
                  Balance updates only when you click Credit for an allowance or salary.
                </p>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/settings?section=income">Manage in Settings</Link>
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {uncreditedMonthlySources.map((src) => (
                <Button
                  key={src.id}
                  size="sm"
                  onClick={() => handleCreditSource(src)}
                  disabled={createTransaction.isPending}
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>
                    Credit {src.name} ({formatINR(src.amount)})
                  </span>
                </Button>
              ))}
            </div>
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
              {summary.netGivenAmount !== 0
                ? `Income − Expenses − Savings − Net Given (${formatINR(summary.netGivenAmount)})`
                : 'Income − Actual Expenses − Savings'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>{incomeLabel}</CardDescription>
              <ArrowUpRight className="h-4 w-4 text-emerald-600" />
            </div>
            <CardTitle className="text-xl font-bold">{formatINR(summary.totalIncome)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-muted-foreground">
              {summary.plannedIncome > 0
                ? `Configured: ${formatINR(summary.plannedIncome)}`
                : 'No active income in Settings'}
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
              {savingsContributions.length} deposit(s) in {periodScopeLabel}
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
            <CardTitle>Pending Payments ({periodScopeLabel})</CardTitle>
            <CardDescription>
              Checklist items awaiting full payment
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
              <span>All planned expenses for {periodScopeLabel} are paid!</span>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {pendingItems.slice(0, 8).map((item) => {
                const remaining = Math.max(0, item.planned_amount - item.paid_amount);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between py-3 first:pt-0 last:pb-0 gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.category_color }}
                        />
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <Badge variant={item.status === 'partial' ? 'warning' : 'outline'}>
                          {item.status === 'partial' ? 'Partial' : 'Pending'}
                        </Badge>
                        {period !== 'monthly' && (
                          <Badge variant="default">{item.month_key}</Badge>
                        )}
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

import { format, parse } from 'date-fns';
import { toNumeric } from '@/lib/currency';
import type {
  IncomeSource,
  LoanRepayment,
  MonthlyBudget,
  MonthlyExpense,
  MonthlyFinancialSummary,
  PersonLoan,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from '@/types/database';

function toPaise(amount: number): number {
  return Math.round(toNumeric(amount) * 100);
}

function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function getActiveMonthlyIncomeTotal(incomeSources: IncomeSource[]): number {
  const totalPaise = incomeSources
    .filter((src) => src.is_active && src.frequency === 'monthly')
    .reduce((sum, src) => sum + toPaise(src.amount), 0);
  return fromPaise(totalPaise);
}

/**
 * Core financial calculation formulas (Section 4):
 * - Total Income = Sum of received income
 * - Actual Expenses = Sum of paid amounts (all recorded expense transactions)
 * - Total Savings = Sum of actual savings contributions
 * - Available Balance = Total Income - Actual Expenses - Total Savings
 * - Pending Expenses = Total Planned Expenses - Total Amount Paid (clamped >= 0 per item)
 * Planned expenses are never counted as actual expenses, and savings are never counted twice.
 */
export function calculateMonthlySummary(params: {
  budget: MonthlyBudget | null;
  monthlyExpenses: MonthlyExpense[];
  transactions: Transaction[];
  savingsContributions: SavingsContribution[];
  loans?: PersonLoan[];
  loanRepayments?: LoanRepayment[];
  plannedIncomeOverride?: number;
}): MonthlyFinancialSummary {
  const {
    budget,
    monthlyExpenses,
    transactions,
    savingsContributions,
    loans = [],
    loanRepayments = [],
    plannedIncomeOverride,
  } = params;

  const incomePaise = transactions
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + toPaise(t.amount), 0);

  const actualExpensesPaise = transactions
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + toPaise(t.amount), 0);

  const totalSavingsPaise = savingsContributions.reduce(
    (sum, c) => sum + toPaise(c.amount),
    0
  );

  const givenPaise = loans
    .filter((l) => l.affects_balance)
    .reduce((sum, l) => sum + toPaise(l.amount), 0);

  const returnedPaise = loanRepayments
    .filter((r) => r.person_loans?.affects_balance ?? true)
    .reduce((sum, r) => sum + toPaise(r.amount), 0);

  const netGivenPaise = givenPaise - returnedPaise;

  let totalPlannedPaise = 0;
  let checklistPaidPaise = 0;
  let pendingPaise = 0;
  let paidCount = 0;
  let partialCount = 0;
  let pendingCount = 0;

  for (const item of monthlyExpenses) {
    const planned = toPaise(item.planned_amount);
    const paid = toPaise(item.paid_amount);
    totalPlannedPaise += planned;
    checklistPaidPaise += paid;
    pendingPaise += Math.max(0, planned - paid);

    if (item.status === 'paid') paidCount += 1;
    else if (item.status === 'partial') partialCount += 1;
    else pendingCount += 1;
  }

  const availablePaise = incomePaise - actualExpensesPaise - totalSavingsPaise - netGivenPaise;

  return {
    totalIncome: fromPaise(incomePaise),
    plannedIncome: toNumeric(plannedIncomeOverride ?? budget?.planned_income ?? 0),
    actualExpenses: fromPaise(actualExpensesPaise),
    totalPlannedExpenses: fromPaise(totalPlannedPaise),
    checklistPaidAmount: fromPaise(checklistPaidPaise),
    pendingExpenses: fromPaise(pendingPaise),
    totalSavings: fromPaise(totalSavingsPaise),
    netGivenAmount: fromPaise(netGivenPaise),
    availableBalance: fromPaise(availablePaise),
    paidCount,
    partialCount,
    pendingCount,
  };
}

export function calculatePeriodPlannedIncome(params: {
  budgets: MonthlyBudget[];
  incomeSources: IncomeSource[];
  currentMonthKey: string;
}): number {
  const { budgets, incomeSources, currentMonthKey } = params;
  const liveMonthlyPaise = toPaise(getActiveMonthlyIncomeTotal(incomeSources));
  const totalPaise = budgets.reduce((sum, b) => {
    if (b.month_key >= currentMonthKey) {
      return sum + liveMonthlyPaise;
    }
    return sum + toPaise(b.planned_income);
  }, 0);
  return fromPaise(totalPaise);
}

export function collectDistinctMonthKeys(
  transactions: Transaction[],
  contributions: SavingsContribution[],
  budgets: MonthlyBudget[],
  fallbackMonthKey: string
): string[] {
  const set = new Set<string>();
  for (const t of transactions) set.add(t.month_key);
  for (const c of contributions) set.add(c.month_key);
  for (const b of budgets) set.add(b.month_key);
  if (set.size === 0) set.add(fallbackMonthKey);
  return Array.from(set).sort();
}

export interface CategoryBreakdownItem {
  name: string;
  amount: number;
  planned: number;
  color: string;
  percentage: number;
}

export function calculateCategoryBreakdown(
  monthlyExpenses: MonthlyExpense[],
  transactions: Transaction[]
): CategoryBreakdownItem[] {
  const map = new Map<string, { amountPaise: number; plannedPaise: number; color: string }>();

  for (const item of monthlyExpenses) {
    const key = item.category_name || 'Other';
    const existing = map.get(key) ?? {
      amountPaise: 0,
      plannedPaise: 0,
      color: item.category_color || '#c026d3',
    };
    existing.plannedPaise += toPaise(item.planned_amount);
    map.set(key, existing);
  }

  for (const txn of transactions) {
    if (txn.type !== 'expense') continue;
    const key = txn.category_name || 'Other';
    const existing = map.get(key) ?? {
      amountPaise: 0,
      plannedPaise: 0,
      color: '#db2777',
    };
    existing.amountPaise += toPaise(txn.amount);
    map.set(key, existing);
  }

  const totalActualPaise = Array.from(map.values()).reduce(
    (sum, item) => sum + item.amountPaise,
    0
  );

  return Array.from(map.entries())
    .map(([name, val]) => ({
      name,
      amount: fromPaise(val.amountPaise),
      planned: fromPaise(val.plannedPaise),
      color: val.color,
      percentage:
        totalActualPaise > 0
          ? Math.round((val.amountPaise / totalActualPaise) * 1000) / 10
          : 0,
    }))
    .filter((entry) => entry.amount > 0 || entry.planned > 0)
    .sort((a, b) => b.amount - a.amount || b.planned - a.planned);
}

export interface MonthlyTrendPoint {
  monthKey: string;
  label: string;
  income: number;
  expenses: number;
  savings: number;
}

export function buildMonthlyTrends(
  monthKeys: string[],
  transactions: Transaction[],
  contributions: SavingsContribution[]
): MonthlyTrendPoint[] {
  return monthKeys.map((monthKey) => {
    const incomePaise = transactions
      .filter((t) => t.month_key === monthKey && t.type === 'income')
      .reduce((sum, t) => sum + toPaise(t.amount), 0);

    const expensesPaise = transactions
      .filter((t) => t.month_key === monthKey && t.type === 'expense')
      .reduce((sum, t) => sum + toPaise(t.amount), 0);

    const savingsPaise = contributions
      .filter((c) => c.month_key === monthKey)
      .reduce((sum, c) => sum + toPaise(c.amount), 0);

    let label = monthKey;
    try {
      label = format(parse(monthKey, 'yyyy-MM', new Date()), 'MMM yy');
    } catch {
      label = monthKey;
    }

    return {
      monthKey,
      label,
      income: fromPaise(incomePaise),
      expenses: fromPaise(expensesPaise),
      savings: fromPaise(savingsPaise),
    };
  });
}

export interface GoalProgress {
  goal: SavingsGoal;
  accumulated: number;
  monthContributed: number;
  percentComplete: number;
  remaining: number;
}

export function calculateGoalProgress(
  goals: SavingsGoal[],
  allContributions: SavingsContribution[],
  currentMonthKey: string
): GoalProgress[] {
  return goals.map((goal) => {
    const goalContribs = allContributions.filter((c) => c.savings_goal_id === goal.id);
    const accumulatedPaise = goalContribs.reduce((sum, c) => sum + toPaise(c.amount), 0);
    const monthPaise = goalContribs
      .filter((c) => c.month_key === currentMonthKey)
      .reduce((sum, c) => sum + toPaise(c.amount), 0);
    const targetPaise = toPaise(goal.target_amount);
    const accumulated = fromPaise(accumulatedPaise);
    const remaining = fromPaise(Math.max(0, targetPaise - accumulatedPaise));
    const percentComplete =
      targetPaise > 0 ? Math.min(100, Math.round((accumulatedPaise / targetPaise) * 1000) / 10) : 0;

    return {
      goal,
      accumulated,
      monthContributed: fromPaise(monthPaise),
      percentComplete,
      remaining,
    };
  });
}

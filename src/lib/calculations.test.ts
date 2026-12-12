import { describe, expect, it } from 'vitest';
import {
  buildMonthlyTrends,
  calculateCategoryBreakdown,
  calculateGoalProgress,
  calculateMonthlySummary,
  calculatePeriodPlannedIncome,
  collectDistinctMonthKeys,
  getActiveMonthlyIncomeTotal,
} from '@/lib/calculations';
import { formatINR } from '@/lib/currency';
import type {
  IncomeSource,
  LoanRepayment,
  MonthlyBudget,
  MonthlyExpense,
  PersonLoan,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from '@/types/database';

describe('Financial calculations', () => {
  const budget: MonthlyBudget = {
    id: 'b1',
    user_id: 'u1',
    month_key: '2026-12',
    month_start: '2026-12-01',
    planned_income: 25000,
    planned_income_snapshot: [],
    notes: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };

  const monthlyExpenses: MonthlyExpense[] = [
    {
      id: 'me1',
      user_id: 'u1',
      monthly_budget_id: 'b1',
      recurring_expense_id: 're1',
      category_id: 'c1',
      category_name: 'Rent',
      category_color: '#c026d3',
      month_key: '2026-12',
      title: 'PG Rent',
      planned_amount: 8500,
      paid_amount: 8500,
      status: 'paid',
      due_date: '2026-12-05',
      last_paid_at: '2026-12-05T08:00:00Z',
      notes: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-05T08:00:00Z',
    },
    {
      id: 'me2',
      user_id: 'u1',
      monthly_budget_id: 'b1',
      recurring_expense_id: 're2',
      category_id: 'c2',
      category_name: 'Travel',
      category_color: '#db2777',
      month_key: '2026-12',
      title: 'Travel',
      planned_amount: 2000,
      paid_amount: 2000,
      status: 'paid',
      due_date: '2026-12-10',
      last_paid_at: '2026-12-06T08:00:00Z',
      notes: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-06T08:00:00Z',
    },
    {
      id: 'me3',
      user_id: 'u1',
      monthly_budget_id: 'b1',
      recurring_expense_id: 're3',
      category_id: 'c3',
      category_name: 'Personal',
      category_color: '#9333ea',
      month_key: '2026-12',
      title: 'Dance Class',
      planned_amount: 3500,
      paid_amount: 3500,
      status: 'paid',
      due_date: '2026-12-07',
      last_paid_at: '2026-12-07T08:00:00Z',
      notes: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-07T08:00:00Z',
    },
    {
      id: 'me4',
      user_id: 'u1',
      monthly_budget_id: 'b1',
      recurring_expense_id: 're4',
      category_id: 'c4',
      category_name: 'Food',
      category_color: '#e11d48',
      month_key: '2026-12',
      title: 'Food',
      planned_amount: 3000,
      paid_amount: 0,
      status: 'pending',
      due_date: '2026-12-15',
      last_paid_at: null,
      notes: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 't1',
      user_id: 'u1',
      month_key: '2026-12',
      type: 'income',
      category_id: null,
      category_name: 'Salary',
      income_source_id: null,
      monthly_expense_id: null,
      title: 'Monthly Salary',
      amount: 25000,
      occurred_at: '2026-12-01T06:00:00Z',
      notes: null,
      created_at: '2026-12-01T06:00:00Z',
      updated_at: '2026-12-01T06:00:00Z',
    },
    {
      id: 't2',
      user_id: 'u1',
      month_key: '2026-12',
      type: 'expense',
      category_id: 'c1',
      category_name: 'Rent',
      income_source_id: null,
      monthly_expense_id: 'me1',
      title: 'PG Rent',
      amount: 8500,
      occurred_at: '2026-12-05T08:00:00Z',
      notes: null,
      created_at: '2026-12-05T08:00:00Z',
      updated_at: '2026-12-05T08:00:00Z',
    },
    {
      id: 't3',
      user_id: 'u1',
      month_key: '2026-12',
      type: 'expense',
      category_id: 'c2',
      category_name: 'Travel',
      income_source_id: null,
      monthly_expense_id: 'me2',
      title: 'Travel',
      amount: 2000,
      occurred_at: '2026-12-06T08:00:00Z',
      notes: null,
      created_at: '2026-12-06T08:00:00Z',
      updated_at: '2026-12-06T08:00:00Z',
    },
    {
      id: 't4',
      user_id: 'u1',
      month_key: '2026-12',
      type: 'expense',
      category_id: 'c3',
      category_name: 'Personal',
      income_source_id: null,
      monthly_expense_id: 'me3',
      title: 'Dance Class',
      amount: 3500,
      occurred_at: '2026-12-07T08:00:00Z',
      notes: null,
      created_at: '2026-12-07T08:00:00Z',
      updated_at: '2026-12-07T08:00:00Z',
    },
  ];

  const savingsContributions: SavingsContribution[] = [
    {
      id: 's1',
      user_id: 'u1',
      savings_goal_id: 'g1',
      month_key: '2026-12',
      amount: 5000,
      contributed_at: '2026-12-08T08:00:00Z',
      notes: null,
      created_at: '2026-12-08T08:00:00Z',
      updated_at: '2026-12-08T08:00:00Z',
    },
  ];

  it('matches Section 4 reference scenario (₹25,000 income, ₹14,000 paid, ₹5,000 savings -> ₹6,000 balance)', () => {
    const summary = calculateMonthlySummary({
      budget,
      monthlyExpenses,
      transactions,
      savingsContributions,
    });

    expect(summary.totalIncome).toBe(25000);
    expect(summary.actualExpenses).toBe(14000);
    expect(summary.totalSavings).toBe(5000);
    expect(summary.availableBalance).toBe(6000);
    expect(summary.totalPlannedExpenses).toBe(17000);
    expect(summary.pendingExpenses).toBe(3000);
    expect(summary.paidCount).toBe(3);
    expect(summary.pendingCount).toBe(1);
  });

  it('supports partial payments without counting planned amounts as actual expenses', () => {
    const partialExpenses: MonthlyExpense[] = [
      {
        ...monthlyExpenses[0],
        paid_amount: 4000,
        status: 'partial',
      },
    ];
    const partialTxns: Transaction[] = [
      transactions[0],
      {
        ...transactions[1],
        amount: 4000,
      },
    ];

    const summary = calculateMonthlySummary({
      budget,
      monthlyExpenses: partialExpenses,
      transactions: partialTxns,
      savingsContributions: [],
    });

    expect(summary.actualExpenses).toBe(4000);
    expect(summary.pendingExpenses).toBe(4500);
    expect(summary.availableBalance).toBe(21000);
    expect(summary.partialCount).toBe(1);
  });

  it('calculates category breakdown percentages accurately', () => {
    const breakdown = calculateCategoryBreakdown(monthlyExpenses, transactions);
    const rent = breakdown.find((b) => b.name === 'Rent');
    expect(rent?.amount).toBe(8500);
    expect(rent?.percentage).toBe(60.7);
  });

  it('builds monthly trend series and goal progress', () => {
    const trends = buildMonthlyTrends(['2026-11', '2026-12'], transactions, savingsContributions);
    expect(trends).toHaveLength(2);
    expect(trends[0].income).toBe(0);
    expect(trends[1]).toMatchObject({
      monthKey: '2026-12',
      income: 25000,
      expenses: 14000,
      savings: 5000,
    });

    const goals: SavingsGoal[] = [
      {
        id: 'g1',
        user_id: 'u1',
        name: 'Emergency Fund',
        target_amount: 100000,
        monthly_target: 5000,
        target_date: null,
        color: '#c026d3',
        is_active: true,
        notes: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ];

    const progress = calculateGoalProgress(goals, savingsContributions, '2026-12');
    expect(progress[0].accumulated).toBe(5000);
    expect(progress[0].percentComplete).toBe(5);
    expect(progress[0].remaining).toBe(95000);
  });

  it('formats Indian Rupees properly', () => {
    expect(formatINR(25000)).toBe('₹25,000');
    expect(formatINR(100000)).toBe('₹1,00,000');
  });

  it('computes live planned income from active monthly income_sources and period aggregations', () => {
    const sources: IncomeSource[] = [
      {
        id: 'i1',
        user_id: 'u1',
        name: 'Primary Salary',
        amount: 42000,
        frequency: 'monthly',
        is_salary: true,
        is_active: true,
        notes: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 'i2',
        user_id: 'u1',
        name: 'Paused Side Gig',
        amount: 8000,
        frequency: 'monthly',
        is_salary: false,
        is_active: false,
        notes: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ];

    expect(getActiveMonthlyIncomeTotal(sources)).toBe(42000);

    const pastBudget: MonthlyBudget = { ...budget, month_key: '2026-11', planned_income: 30000 };
    const currentBudget: MonthlyBudget = { ...budget, month_key: '2026-12', planned_income: 25000 };

    expect(
      calculatePeriodPlannedIncome({
        budgets: [pastBudget, currentBudget],
        incomeSources: sources,
        currentMonthKey: '2026-12',
      })
    ).toBe(72000);

    expect(
      collectDistinctMonthKeys(transactions, savingsContributions, [pastBudget, currentBudget], '2026-12')
    ).toEqual(['2026-11', '2026-12']);
  });

  it('adjusts available balance for money given and partial returns when affects_balance is enabled', () => {
    const loans: PersonLoan[] = [
      {
        id: 'l1',
        user_id: 'u1',
        month_key: '2026-12',
        person_name: 'Ramesh',
        amount: 2000,
        returned_amount: 500,
        status: 'partial',
        given_at: '2026-12-09T10:00:00Z',
        due_date: null,
        last_returned_at: '2026-12-10T10:00:00Z',
        affects_balance: true,
        notes: null,
        created_at: '2026-12-09T10:00:00Z',
        updated_at: '2026-12-10T10:00:00Z',
      },
      {
        id: 'l2',
        user_id: 'u1',
        month_key: '2026-12',
        person_name: 'Informal',
        amount: 1000,
        returned_amount: 0,
        status: 'pending',
        given_at: '2026-12-09T10:00:00Z',
        due_date: null,
        last_returned_at: null,
        affects_balance: false,
        notes: null,
        created_at: '2026-12-09T10:00:00Z',
        updated_at: '2026-12-09T10:00:00Z',
      },
    ];

    const loanRepayments: LoanRepayment[] = [
      {
        id: 'r1',
        user_id: 'u1',
        loan_id: 'l1',
        month_key: '2026-12',
        amount: 500,
        returned_at: '2026-12-10T10:00:00Z',
        notes: null,
        created_at: '2026-12-10T10:00:00Z',
        updated_at: '2026-12-10T10:00:00Z',
        person_loans: { affects_balance: true },
      },
    ];

    const summary = calculateMonthlySummary({
      budget,
      monthlyExpenses,
      transactions,
      savingsContributions,
      loans,
      loanRepayments,
    });

    // 25,000 - 14,000 - 5,000 - (2,000 - 500) = 4,500
    expect(summary.netGivenAmount).toBe(1500);
    expect(summary.availableBalance).toBe(4500);
  });
});

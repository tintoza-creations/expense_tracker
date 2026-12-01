import { supabase } from '@/lib/supabase';
import { toNumeric } from '@/lib/currency';
import { getCurrentMonthKey } from '@/utils/dates';
import type {
  ExpenseCategory,
  IncomeSource,
  MonthlyBudget,
  MonthlyExpense,
  Profile,
  RecurringExpense,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from '@/types/database';

function normalizeMonthlyExpense(row: MonthlyExpense): MonthlyExpense {
  return {
    ...row,
    planned_amount: toNumeric(row.planned_amount),
    paid_amount: toNumeric(row.paid_amount),
  };
}

function normalizeTransaction(row: Transaction): Transaction {
  return {
    ...row,
    amount: toNumeric(row.amount),
  };
}

function normalizeIncomeSource(row: IncomeSource): IncomeSource {
  return {
    ...row,
    amount: toNumeric(row.amount),
  };
}

function normalizeRecurring(row: RecurringExpense): RecurringExpense {
  return {
    ...row,
    amount: toNumeric(row.amount),
  };
}

function normalizeGoal(row: SavingsGoal): SavingsGoal {
  return {
    ...row,
    target_amount: toNumeric(row.target_amount),
    monthly_target: toNumeric(row.monthly_target),
  };
}

function normalizeContribution(row: SavingsContribution): SavingsContribution {
  return {
    ...row,
    amount: toNumeric(row.amount),
  };
}

export async function ensureUserDefaults(userId: string, fullName?: string): Promise<void> {
  const { error } = await supabase.rpc('initialize_user_defaults', {
    p_user_id: userId,
    p_full_name: fullName ?? null,
  });
  if (error) throw error;
}

export async function generateMonthlyPlan(userId: string, monthKey: string): Promise<string> {
  const { data, error } = await supabase.rpc('generate_monthly_plan', {
    p_user_id: userId,
    p_month: monthKey,
  });
  if (error) throw error;
  return data as string;
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export async function updateProfile(
  userId: string,
  updates: Partial<Pick<Profile, 'full_name' | 'currency' | 'timezone'>>
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('user_id', userId)
    .select()
    .single();
  if (error) throw error;
  return data as Profile;
}

// Income Sources
export async function fetchIncomeSources(userId: string): Promise<IncomeSource[]> {
  const { data, error } = await supabase
    .from('income_sources')
    .select('*')
    .eq('user_id', userId)
    .order('is_salary', { ascending: false })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as IncomeSource[]).map(normalizeIncomeSource);
}

async function syncCurrentAndFuturePlannedIncome(userId: string): Promise<void> {
  const sources = await fetchIncomeSources(userId);
  const activeMonthly = sources.filter((s) => s.is_active && s.frequency === 'monthly');
  const totalPlanned = activeMonthly.reduce((sum, s) => sum + toNumeric(s.amount), 0);
  const snapshot = activeMonthly.map((s) => ({
    income_source_id: s.id,
    name: s.name,
    amount: toNumeric(s.amount),
    is_salary: s.is_salary,
  }));

  const currentMonthKey = getCurrentMonthKey();
  const { error } = await supabase
    .from('monthly_budgets')
    .update({
      planned_income: totalPlanned,
      planned_income_snapshot: snapshot,
    })
    .eq('user_id', userId)
    .gte('month_key', currentMonthKey);
  if (error) throw error;
}

export async function upsertIncomeSource(
  userId: string,
  payload: Omit<IncomeSource, 'id' | 'user_id' | 'created_at' | 'updated_at'> & { id?: string }
): Promise<IncomeSource> {
  const { id, ...rest } = payload;
  if (id) {
    const { data, error } = await supabase
      .from('income_sources')
      .update(rest)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) throw error;
    await syncCurrentAndFuturePlannedIncome(userId);
    return normalizeIncomeSource(data as IncomeSource);
  }
  const { data, error } = await supabase
    .from('income_sources')
    .insert({ ...rest, user_id: userId })
    .select()
    .single();
  if (error) throw error;
  await syncCurrentAndFuturePlannedIncome(userId);
  return normalizeIncomeSource(data as IncomeSource);
}

export async function deleteIncomeSource(userId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('income_sources')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
  await syncCurrentAndFuturePlannedIncome(userId);
}

// Categories
export async function fetchCategories(userId: string): Promise<ExpenseCategory[]> {
  const { data, error } = await supabase
    .from('expense_categories')
    .select('*')
    .eq('user_id', userId)
    .order('is_default', { ascending: false })
    .order('name', { ascending: true });
  if (error) throw error;
  return data as ExpenseCategory[];
}

export async function createCategory(
  userId: string,
  payload: Pick<ExpenseCategory, 'name' | 'color' | 'icon'>
): Promise<ExpenseCategory> {
  const { data, error } = await supabase
    .from('expense_categories')
    .insert({ ...payload, user_id: userId, is_default: false })
    .select()
    .single();
  if (error) throw error;
  return data as ExpenseCategory;
}

export async function updateCategory(
  userId: string,
  id: string,
  payload: Partial<Pick<ExpenseCategory, 'name' | 'color' | 'icon'>>
): Promise<ExpenseCategory> {
  const { data, error } = await supabase
    .from('expense_categories')
    .update(payload)
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single();
  if (error) throw error;
  return data as ExpenseCategory;
}

export async function deleteCategory(userId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('expense_categories')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

// Recurring Expenses
export async function fetchRecurringExpenses(userId: string): Promise<RecurringExpense[]> {
  const { data, error } = await supabase
    .from('recurring_expenses')
    .select('*, expense_categories(id, name, color, icon)')
    .eq('user_id', userId)
    .order('due_day', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as RecurringExpense[]).map(normalizeRecurring);
}

export async function upsertRecurringExpense(
  userId: string,
  payload: {
    id?: string;
    name: string;
    amount: number;
    category_id: string | null;
    due_day: number;
    is_active: boolean;
    notes: string | null;
  }
): Promise<RecurringExpense> {
  const { id, ...rest } = payload;
  const currentMonthKey = getCurrentMonthKey();

  if (id) {
    const { data, error } = await supabase
      .from('recurring_expenses')
      .update(rest)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*, expense_categories(id, name, color, icon)')
      .single();
    if (error) throw error;
    const updated = normalizeRecurring(data as RecurringExpense);

    if (!updated.is_active) {
      // Remove unpaid current/future generated rows when paused
      const { error: delErr } = await supabase
        .from('monthly_expenses')
        .delete()
        .eq('user_id', userId)
        .eq('recurring_expense_id', updated.id)
        .gte('month_key', currentMonthKey)
        .eq('paid_amount', 0)
        .eq('status', 'pending');
      if (delErr) throw delErr;
    } else {
      // Update unpaid current/future snapshots with new template values
      const { error: updErr } = await supabase
        .from('monthly_expenses')
        .update({
          title: updated.name,
          planned_amount: updated.amount,
          category_id: updated.category_id,
          category_name: updated.expense_categories?.name ?? 'Uncategorized',
          category_color: updated.expense_categories?.color ?? '#c026d3',
          notes: updated.notes,
        })
        .eq('user_id', userId)
        .eq('recurring_expense_id', updated.id)
        .gte('month_key', currentMonthKey)
        .eq('paid_amount', 0)
        .eq('status', 'pending');
      if (updErr) throw updErr;

      // Also ensure any already-generated current/future month gets this item if missing
      await generateMonthlyPlan(userId, currentMonthKey);
    }

    return updated;
  }

  const { data, error } = await supabase
    .from('recurring_expenses')
    .insert({ ...rest, user_id: userId })
    .select('*, expense_categories(id, name, color, icon)')
    .single();
  if (error) throw error;
  const created = normalizeRecurring(data as RecurringExpense);

  if (created.is_active) {
    await generateMonthlyPlan(userId, currentMonthKey);
  }

  return created;
}

export async function deleteRecurringExpense(userId: string, id: string): Promise<void> {
  const currentMonthKey = getCurrentMonthKey();

  // Remove unpaid current/future generated rows BEFORE deleting template (preserving paid/past history)
  const { error: cleanupErr } = await supabase
    .from('monthly_expenses')
    .delete()
    .eq('user_id', userId)
    .eq('recurring_expense_id', id)
    .gte('month_key', currentMonthKey)
    .eq('paid_amount', 0)
    .eq('status', 'pending');
  if (cleanupErr) throw cleanupErr;

  const { error } = await supabase
    .from('recurring_expenses')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

// Monthly Budget & Monthly Checklist
export async function fetchMonthlyBudget(
  userId: string,
  monthKey: string
): Promise<MonthlyBudget | null> {
  const { data, error } = await supabase
    .from('monthly_budgets')
    .select('*')
    .eq('user_id', userId)
    .eq('month_key', monthKey)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    ...(data as MonthlyBudget),
    planned_income: toNumeric((data as MonthlyBudget).planned_income),
  };
}

export async function fetchMonthlyExpenses(
  userId: string,
  monthKey: string
): Promise<MonthlyExpense[]> {
  const { data, error } = await supabase
    .from('monthly_expenses')
    .select('*')
    .eq('user_id', userId)
    .eq('month_key', monthKey)
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as MonthlyExpense[]).map(normalizeMonthlyExpense);
}

export async function createMonthlyExpense(
  userId: string,
  payload: {
    monthly_budget_id: string;
    month_key: string;
    title: string;
    planned_amount: number;
    category_id: string | null;
    category_name: string;
    category_color: string;
    due_date: string | null;
    notes: string | null;
  }
): Promise<MonthlyExpense> {
  const { data, error } = await supabase
    .from('monthly_expenses')
    .insert({
      ...payload,
      user_id: userId,
      recurring_expense_id: null,
      paid_amount: 0,
      status: 'pending',
    })
    .select()
    .single();
  if (error) throw error;
  return normalizeMonthlyExpense(data as MonthlyExpense);
}

export async function updateMonthlyExpense(
  userId: string,
  id: string,
  payload: Partial<
    Pick<
      MonthlyExpense,
      'title' | 'planned_amount' | 'category_id' | 'category_name' | 'category_color' | 'due_date' | 'notes'
    >
  >
): Promise<MonthlyExpense> {
  const { data, error } = await supabase
    .from('monthly_expenses')
    .update(payload)
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single();
  if (error) throw error;
  return normalizeMonthlyExpense(data as MonthlyExpense);
}

export async function deleteMonthlyExpense(userId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('monthly_expenses')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function recordMonthlyExpensePayment(payload: {
  monthlyExpenseId: string;
  amount: number;
  occurredAt?: string;
  notes?: string | null;
}): Promise<MonthlyExpense> {
  const { data, error } = await supabase.rpc('record_monthly_expense_payment', {
    p_monthly_expense_id: payload.monthlyExpenseId,
    p_amount: payload.amount,
    p_occurred_at: payload.occurredAt ?? new Date().toISOString(),
    p_notes: payload.notes ?? null,
  });
  if (error) throw error;
  return normalizeMonthlyExpense(data as MonthlyExpense);
}

// Transactions
export async function fetchTransactions(
  userId: string,
  monthKeys?: string[]
): Promise<Transaction[]> {
  let query = supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .order('occurred_at', { ascending: false });

  if (monthKeys && monthKeys.length > 0) {
    query = query.in('month_key', monthKeys);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data as Transaction[]).map(normalizeTransaction);
}

export async function fetchExpenseItemPayments(
  userId: string,
  monthlyExpenseId: string
): Promise<Transaction[]> {
  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .eq('monthly_expense_id', monthlyExpenseId)
    .order('occurred_at', { ascending: false });
  if (error) throw error;
  return (data as Transaction[]).map(normalizeTransaction);
}

export async function createTransaction(
  userId: string,
  payload: {
    month_key: string;
    type: 'income' | 'expense';
    title: string;
    amount: number;
    category_id?: string | null;
    category_name: string;
    income_source_id?: string | null;
    occurred_at: string;
    notes?: string | null;
  }
): Promise<Transaction> {
  const { data, error } = await supabase
    .from('transactions')
    .insert({
      user_id: userId,
      month_key: payload.month_key,
      type: payload.type,
      title: payload.title,
      amount: payload.amount,
      category_id: payload.category_id ?? null,
      category_name: payload.category_name,
      income_source_id: payload.income_source_id ?? null,
      monthly_expense_id: null,
      occurred_at: payload.occurred_at,
      notes: payload.notes ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return normalizeTransaction(data as Transaction);
}

export async function deleteTransactionAtomic(transactionId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_transaction_atomic', {
    p_transaction_id: transactionId,
  });
  if (error) throw error;
}

// Savings Goals & Contributions
export async function fetchSavingsGoals(userId: string): Promise<SavingsGoal[]> {
  const { data, error } = await supabase
    .from('savings_goals')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as SavingsGoal[]).map(normalizeGoal);
}

export async function upsertSavingsGoal(
  userId: string,
  payload: {
    id?: string;
    name: string;
    target_amount: number;
    monthly_target: number;
    target_date: string | null;
    color: string;
    is_active: boolean;
    notes: string | null;
  }
): Promise<SavingsGoal> {
  const { id, ...rest } = payload;
  if (id) {
    const { data, error } = await supabase
      .from('savings_goals')
      .update(rest)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) throw error;
    return normalizeGoal(data as SavingsGoal);
  }
  const { data, error } = await supabase
    .from('savings_goals')
    .insert({ ...rest, user_id: userId })
    .select()
    .single();
  if (error) throw error;
  return normalizeGoal(data as SavingsGoal);
}

export async function deleteSavingsGoal(userId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('savings_goals')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function fetchSavingsContributions(
  userId: string,
  monthKeys?: string[]
): Promise<SavingsContribution[]> {
  let query = supabase
    .from('savings_contributions')
    .select('*, savings_goals(id, name, color)')
    .eq('user_id', userId)
    .order('contributed_at', { ascending: false });

  if (monthKeys && monthKeys.length > 0) {
    query = query.in('month_key', monthKeys);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data as SavingsContribution[]).map(normalizeContribution);
}

export async function createSavingsContribution(
  userId: string,
  payload: {
    savings_goal_id: string;
    month_key: string;
    amount: number;
    contributed_at: string;
    notes?: string | null;
  }
): Promise<SavingsContribution> {
  const { data, error } = await supabase
    .from('savings_contributions')
    .insert({
      user_id: userId,
      savings_goal_id: payload.savings_goal_id,
      month_key: payload.month_key,
      amount: payload.amount,
      contributed_at: payload.contributed_at,
      notes: payload.notes ?? null,
    })
    .select('*, savings_goals(id, name, color)')
    .single();
  if (error) throw error;
  return normalizeContribution(data as SavingsContribution);
}

export async function deleteSavingsContribution(userId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('savings_contributions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

export type DashboardPeriod = 'monthly' | 'yearly' | 'all';

export interface DashboardPeriodData {
  budgets: MonthlyBudget[];
  monthlyExpenses: MonthlyExpense[];
  transactions: Transaction[];
  savingsContributions: SavingsContribution[];
  incomeSources: IncomeSource[];
}

export async function fetchDashboardPeriodData(
  userId: string,
  params: { period: DashboardPeriod; monthKey: string; year: string }
): Promise<DashboardPeriodData> {
  const { period, monthKey, year } = params;

  if (period === 'monthly') {
    await generateMonthlyPlan(userId, monthKey);
    const [budget, monthlyExpenses, transactions, savingsContributions, incomeSources] =
      await Promise.all([
        fetchMonthlyBudget(userId, monthKey),
        fetchMonthlyExpenses(userId, monthKey),
        fetchTransactions(userId, [monthKey]),
        fetchSavingsContributions(userId, [monthKey]),
        fetchIncomeSources(userId),
      ]);
    return {
      budgets: budget ? [budget] : [],
      monthlyExpenses,
      transactions,
      savingsContributions,
      incomeSources,
    };
  }

  // Ensure current month plan exists when viewing yearly/all
  const currentMonthKey = getCurrentMonthKey();
  if (period === 'all' || year === currentMonthKey.slice(0, 4)) {
    await generateMonthlyPlan(userId, currentMonthKey);
  }

  let budgetsQuery = supabase
    .from('monthly_budgets')
    .select('*')
    .eq('user_id', userId)
    .order('month_key', { ascending: true });

  let expensesQuery = supabase
    .from('monthly_expenses')
    .select('*')
    .eq('user_id', userId)
    .order('month_key', { ascending: false })
    .order('due_date', { ascending: true, nullsFirst: false });

  let txnsQuery = supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .order('occurred_at', { ascending: false });

  let contribQuery = supabase
    .from('savings_contributions')
    .select('*, savings_goals(id, name, color)')
    .eq('user_id', userId)
    .order('contributed_at', { ascending: false });

  if (period === 'yearly') {
    const pattern = `${year}-%`;
    budgetsQuery = budgetsQuery.like('month_key', pattern);
    expensesQuery = expensesQuery.like('month_key', pattern);
    txnsQuery = txnsQuery.like('month_key', pattern);
    contribQuery = contribQuery.like('month_key', pattern);
  }

  const [budgetsRes, expensesRes, txnsRes, contribRes, incomeSources] = await Promise.all([
    budgetsQuery,
    expensesQuery,
    txnsQuery,
    contribQuery,
    fetchIncomeSources(userId),
  ]);

  if (budgetsRes.error) throw budgetsRes.error;
  if (expensesRes.error) throw expensesRes.error;
  if (txnsRes.error) throw txnsRes.error;
  if (contribRes.error) throw contribRes.error;

  return {
    budgets: (budgetsRes.data as MonthlyBudget[]).map((b) => ({
      ...b,
      planned_income: toNumeric(b.planned_income),
    })),
    monthlyExpenses: (expensesRes.data as MonthlyExpense[]).map(normalizeMonthlyExpense),
    transactions: (txnsRes.data as Transaction[]).map(normalizeTransaction),
    savingsContributions: (contribRes.data as SavingsContribution[]).map(normalizeContribution),
    incomeSources,
  };
}

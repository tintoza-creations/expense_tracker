import { supabase } from '@/lib/supabase';
import { toNumeric } from '@/lib/currency';
import { getCurrentMonthKey } from '@/utils/dates';
import type {
  ExpenseCategory,
  IncomeSource,
  LoanRepayment,
  MonthlyBudget,
  MonthlyExpense,
  PersonLoan,
  Profile,
  RecurringExpense,
  SavingsContribution,
  SavingsGoal,
  TodoItem,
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

function normalizeLoan(row: PersonLoan): PersonLoan {
  return {
    ...row,
    amount: toNumeric(row.amount),
    returned_amount: toNumeric(row.returned_amount),
  };
}

function normalizeLoanRepayment(row: LoanRepayment): LoanRepayment {
  return {
    ...row,
    amount: toNumeric(row.amount),
  };
}

function normalizeTodoItem(row: TodoItem): TodoItem {
  return {
    ...row,
    spent_amount: row.spent_amount !== null ? toNumeric(row.spent_amount) : null,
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
  const [templatesRes, mappedRes] = await Promise.all([
    supabase
      .from('recurring_expenses')
      .select('*, expense_categories(id, name, color, icon)')
      .eq('user_id', userId)
      .order('due_day', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('monthly_expenses')
      .select('recurring_expense_id, month_key')
      .eq('user_id', userId)
      .not('recurring_expense_id', 'is', null),
  ]);

  if (templatesRes.error) throw templatesRes.error;
  if (mappedRes.error) throw mappedRes.error;

  const mappedByTemplate = new Map<string, string[]>();
  for (const row of mappedRes.data as { recurring_expense_id: string | null; month_key: string }[]) {
    if (!row.recurring_expense_id) continue;
    const list = mappedByTemplate.get(row.recurring_expense_id) ?? [];
    if (!list.includes(row.month_key)) list.push(row.month_key);
    mappedByTemplate.set(row.recurring_expense_id, list);
  }

  return (templatesRes.data as RecurringExpense[]).map((row) => ({
    ...normalizeRecurring(row),
    mapped_months: (mappedByTemplate.get(row.id) ?? []).sort(),
  }));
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

    if (updated.is_active) {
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
  const { data: mappedRows, error: checkErr } = await supabase
    .from('monthly_expenses')
    .select('month_key')
    .eq('user_id', userId)
    .eq('recurring_expense_id', id);
  if (checkErr) throw checkErr;

  if (mappedRows && mappedRows.length > 0) {
    const months = Array.from(new Set(mappedRows.map((r) => r.month_key))).sort().join(', ');
    throw new Error(
      `Cannot delete this template because it is mapped to monthly plan(s): ${months}. Toggle it off to pause for future months instead.`
    );
  }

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

// Money Given / Lending
export async function fetchLoans(userId: string, monthKeys?: string[]): Promise<PersonLoan[]> {
  let query = supabase
    .from('person_loans')
    .select('*')
    .eq('user_id', userId)
    .order('given_at', { ascending: false });

  if (monthKeys && monthKeys.length > 0) {
    query = query.in('month_key', monthKeys);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data as PersonLoan[]).map(normalizeLoan);
}

export async function fetchLoanRepayments(
  userId: string,
  loanId?: string,
  monthKeys?: string[]
): Promise<LoanRepayment[]> {
  let query = supabase
    .from('loan_repayments')
    .select('*, person_loans(affects_balance)')
    .eq('user_id', userId)
    .order('returned_at', { ascending: false });

  if (loanId) {
    query = query.eq('loan_id', loanId);
  }
  if (monthKeys && monthKeys.length > 0) {
    query = query.in('month_key', monthKeys);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data as LoanRepayment[]).map(normalizeLoanRepayment);
}

export async function upsertLoan(
  userId: string,
  payload: {
    id?: string;
    person_name: string;
    amount: number;
    month_key: string;
    given_at: string;
    due_date: string | null;
    affects_balance: boolean;
    notes: string | null;
  }
): Promise<PersonLoan> {
  const { id, ...rest } = payload;
  if (id) {
    const { data: existing, error: fetchErr } = await supabase
      .from('person_loans')
      .select('returned_amount')
      .eq('id', id)
      .eq('user_id', userId)
      .single();
    if (fetchErr) throw fetchErr;

    const returnedAmt = toNumeric(existing.returned_amount);
    const nextStatus =
      returnedAmt <= 0 ? 'pending' : returnedAmt >= rest.amount ? 'returned' : 'partial';

    const { data, error } = await supabase
      .from('person_loans')
      .update({ ...rest, status: nextStatus })
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) throw error;
    return normalizeLoan(data as PersonLoan);
  }

  const { data, error } = await supabase
    .from('person_loans')
    .insert({
      ...rest,
      user_id: userId,
      returned_amount: 0,
      status: 'pending',
    })
    .select()
    .single();
  if (error) throw error;
  return normalizeLoan(data as PersonLoan);
}

export async function deleteLoan(userId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('person_loans')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function recordLoanRepayment(payload: {
  loanId: string;
  amount: number;
  returnedAt?: string;
  monthKey?: string;
  notes?: string | null;
}): Promise<PersonLoan> {
  const { data, error } = await supabase.rpc('record_loan_repayment', {
    p_loan_id: payload.loanId,
    p_amount: payload.amount,
    p_returned_at: payload.returnedAt ?? new Date().toISOString(),
    p_notes: payload.notes ?? null,
    p_month_key: payload.monthKey ?? null,
  });
  if (error) throw error;
  return normalizeLoan(data as PersonLoan);
}

export async function deleteLoanRepaymentAtomic(repaymentId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_loan_repayment_atomic', {
    p_repayment_id: repaymentId,
  });
  if (error) throw error;
}

export type DashboardPeriod = 'monthly' | 'yearly' | 'all';

export interface DashboardPeriodData {
  budgets: MonthlyBudget[];
  monthlyExpenses: MonthlyExpense[];
  transactions: Transaction[];
  savingsContributions: SavingsContribution[];
  incomeSources: IncomeSource[];
  loans: PersonLoan[];
  loanRepayments: LoanRepayment[];
}

export async function fetchDashboardPeriodData(
  userId: string,
  params: { period: DashboardPeriod; monthKey: string; year: string }
): Promise<DashboardPeriodData> {
  const { period, monthKey, year } = params;

  if (period === 'monthly') {
    await generateMonthlyPlan(userId, monthKey);
    const [
      budget,
      monthlyExpenses,
      transactions,
      savingsContributions,
      incomeSources,
      loans,
      loanRepayments,
    ] = await Promise.all([
      fetchMonthlyBudget(userId, monthKey),
      fetchMonthlyExpenses(userId, monthKey),
      fetchTransactions(userId, [monthKey]),
      fetchSavingsContributions(userId, [monthKey]),
      fetchIncomeSources(userId),
      fetchLoans(userId, [monthKey]),
      fetchLoanRepayments(userId, undefined, [monthKey]),
    ]);
    return {
      budgets: budget ? [budget] : [],
      monthlyExpenses,
      transactions,
      savingsContributions,
      incomeSources,
      loans,
      loanRepayments,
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

  let loansQuery = supabase
    .from('person_loans')
    .select('*')
    .eq('user_id', userId)
    .order('given_at', { ascending: false });

  let repaymentsQuery = supabase
    .from('loan_repayments')
    .select('*, person_loans(affects_balance)')
    .eq('user_id', userId)
    .order('returned_at', { ascending: false });

  if (period === 'yearly') {
    const pattern = `${year}-%`;
    budgetsQuery = budgetsQuery.like('month_key', pattern);
    expensesQuery = expensesQuery.like('month_key', pattern);
    txnsQuery = txnsQuery.like('month_key', pattern);
    contribQuery = contribQuery.like('month_key', pattern);
    loansQuery = loansQuery.like('month_key', pattern);
    repaymentsQuery = repaymentsQuery.like('month_key', pattern);
  }

  const [budgetsRes, expensesRes, txnsRes, contribRes, incomeSources, loansRes, repaymentsRes] =
    await Promise.all([
      budgetsQuery,
      expensesQuery,
      txnsQuery,
      contribQuery,
      fetchIncomeSources(userId),
      loansQuery,
      repaymentsQuery,
    ]);

  if (budgetsRes.error) throw budgetsRes.error;
  if (expensesRes.error) throw expensesRes.error;
  if (txnsRes.error) throw txnsRes.error;
  if (contribRes.error) throw contribRes.error;
  if (loansRes.error) throw loansRes.error;
  if (repaymentsRes.error) throw repaymentsRes.error;

  return {
    budgets: (budgetsRes.data as MonthlyBudget[]).map((b) => ({
      ...b,
      planned_income: toNumeric(b.planned_income),
    })),
    monthlyExpenses: (expensesRes.data as MonthlyExpense[]).map(normalizeMonthlyExpense),
    transactions: (txnsRes.data as Transaction[]).map(normalizeTransaction),
    savingsContributions: (contribRes.data as SavingsContribution[]).map(normalizeContribution),
    incomeSources,
    loans: (loansRes.data as PersonLoan[]).map(normalizeLoan),
    loanRepayments: (repaymentsRes.data as LoanRepayment[]).map(normalizeLoanRepayment),
  };
}

// Settings To Do Items
export async function fetchTodoItems(userId: string): Promise<TodoItem[]> {
  const { data, error } = await supabase
    .from('todo_items')
    .select('*, expense_categories(id, name, color), monthly_expenses(id, title, month_key)')
    .eq('user_id', userId)
    .order('is_completed', { ascending: true })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as TodoItem[]).map(normalizeTodoItem);
}

export async function createTodoItem(userId: string, name: string): Promise<TodoItem> {
  const { data, error } = await supabase
    .from('todo_items')
    .insert({ user_id: userId, name })
    .select('*, expense_categories(id, name, color), monthly_expenses(id, title, month_key)')
    .single();
  if (error) throw error;
  return normalizeTodoItem(data as TodoItem);
}

export async function completeTodoItem(payload: {
  todoId: string;
  spentAmount: number;
  categoryId: string | null;
  monthKey: string;
  occurredAt: string;
  notes?: string | null;
  targetMonthlyExpenseId?: string | null;
}): Promise<TodoItem> {
  const { data, error } = await supabase.rpc('complete_todo_item', {
    p_todo_id: payload.todoId,
    p_spent_amount: payload.spentAmount,
    p_category_id: payload.categoryId,
    p_month_key: payload.monthKey,
    p_occurred_at: payload.occurredAt,
    p_notes: payload.notes ?? null,
    p_target_monthly_expense_id: payload.targetMonthlyExpenseId ?? null,
  });
  if (error) throw error;
  return normalizeTodoItem(data as TodoItem);
}

export async function reopenTodoItem(todoId: string): Promise<TodoItem> {
  const { data, error } = await supabase.rpc('reopen_todo_item', {
    p_todo_id: todoId,
  });
  if (error) throw error;
  return normalizeTodoItem(data as TodoItem);
}

export async function deleteTodoItem(userId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('todo_items')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

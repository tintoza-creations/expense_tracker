export type PaymentStatus = 'pending' | 'partial' | 'paid';
export type LoanStatus = 'pending' | 'partial' | 'returned';
export type TransactionType = 'income' | 'expense';
export type IncomeFrequency = 'monthly' | 'one_time';

export interface Profile {
  id: string;
  user_id: string;
  full_name: string | null;
  currency: string;
  locale: string;
  timezone: string;
  initialized_defaults: boolean;
  created_at: string;
  updated_at: string;
}

export interface IncomeSource {
  id: string;
  user_id: string;
  name: string;
  amount: number;
  frequency: IncomeFrequency;
  is_salary: boolean;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenseCategory {
  id: string;
  user_id: string;
  name: string;
  color: string;
  icon: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface RecurringExpense {
  id: string;
  user_id: string;
  category_id: string | null;
  name: string;
  amount: number;
  due_day: number;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  expense_categories?: Pick<ExpenseCategory, 'id' | 'name' | 'color' | 'icon'> | null;
  mapped_months?: string[];
}

export interface PlannedIncomeItem {
  income_source_id: string;
  name: string;
  amount: number;
  is_salary: boolean;
}

export interface MonthlyBudget {
  id: string;
  user_id: string;
  month_key: string;
  month_start: string;
  planned_income: number;
  planned_income_snapshot: PlannedIncomeItem[];
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonthlyExpense {
  id: string;
  user_id: string;
  monthly_budget_id: string;
  recurring_expense_id: string | null;
  category_id: string | null;
  category_name: string;
  category_color: string;
  month_key: string;
  title: string;
  planned_amount: number;
  paid_amount: number;
  status: PaymentStatus;
  due_date: string | null;
  last_paid_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  month_key: string;
  type: TransactionType;
  category_id: string | null;
  category_name: string;
  income_source_id: string | null;
  monthly_expense_id: string | null;
  title: string;
  amount: number;
  occurred_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SavingsGoal {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  monthly_target: number;
  target_date: string | null;
  color: string;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SavingsContribution {
  id: string;
  user_id: string;
  savings_goal_id: string;
  month_key: string;
  amount: number;
  contributed_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  savings_goals?: Pick<SavingsGoal, 'id' | 'name' | 'color'> | null;
}

export interface PersonLoan {
  id: string;
  user_id: string;
  month_key: string;
  person_name: string;
  amount: number;
  returned_amount: number;
  status: LoanStatus;
  given_at: string;
  due_date: string | null;
  last_returned_at: string | null;
  affects_balance: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoanRepayment {
  id: string;
  user_id: string;
  loan_id: string;
  month_key: string;
  amount: number;
  returned_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  person_loans?: { affects_balance: boolean } | null;
}

export interface TodoItem {
  id: string;
  user_id: string;
  name: string;
  is_completed: boolean;
  spent_amount: number | null;
  category_id: string | null;
  monthly_expense_id: string | null;
  transaction_id: string | null;
  created_new_expense: boolean;
  completed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  expense_categories?: Pick<ExpenseCategory, 'id' | 'name' | 'color'> | null;
  monthly_expenses?: Pick<MonthlyExpense, 'id' | 'title' | 'month_key'> | null;
}

export interface MonthlyFinancialSummary {
  totalIncome: number;
  plannedIncome: number;
  actualExpenses: number;
  totalPlannedExpenses: number;
  checklistPaidAmount: number;
  pendingExpenses: number;
  totalSavings: number;
  netGivenAmount: number;
  availableBalance: number;
  paidCount: number;
  partialCount: number;
  pendingCount: number;
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import {
  completeTodoItem,
  createCategory,
  createMonthlyExpense,
  createSavingsContribution,
  createTodoItem,
  createTransaction,
  deleteCategory,
  deleteIncomeSource,
  deleteLoan,
  deleteLoanRepaymentAtomic,
  deleteMonthlyExpense,
  deleteRecurringExpense,
  deleteSavingsContribution,
  deleteSavingsGoal,
  deleteTodoItem,
  deleteTransactionAtomic,
  fetchCategories,
  fetchDashboardPeriodData,
  fetchExpenseItemPayments,
  fetchIncomeSources,
  fetchLoanRepayments,
  fetchLoans,
  fetchMonthlyBudget,
  fetchMonthlyExpenses,
  fetchProfile,
  fetchRecurringExpenses,
  fetchSavingsContributions,
  fetchSavingsGoals,
  fetchTodoItems,
  fetchTransactions,
  generateMonthlyPlan,
  recordLoanRepayment,
  recordMonthlyExpensePayment,
  reopenTodoItem,
  type DashboardPeriod,
  updateCategory,
  updateMonthlyExpense,
  updateProfile,
  upsertIncomeSource,
  upsertLoan,
  upsertRecurringExpense,
  upsertSavingsGoal,
} from '@/services/financeService';
import { getRecentMonthKeys } from '@/utils/dates';

export function useDashboardPeriodData(
  period: DashboardPeriod,
  monthKey: string,
  year: string
) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['dashboard-period', userId, period, monthKey, year],
    enabled: Boolean(userId),
    queryFn: () => fetchDashboardPeriodData(userId!, { period, monthKey, year }),
  });
}

export function useMonthlyPlanData(monthKey: string) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['monthly-plan', userId, monthKey],
    enabled: Boolean(userId && monthKey),
    queryFn: async () => {
      if (!userId) throw new Error('Not authenticated');
      await generateMonthlyPlan(userId, monthKey);
      const [budget, monthlyExpenses, transactions, savingsContributions] = await Promise.all([
        fetchMonthlyBudget(userId, monthKey),
        fetchMonthlyExpenses(userId, monthKey),
        fetchTransactions(userId, [monthKey]),
        fetchSavingsContributions(userId, [monthKey]),
      ]);
      return { budget, monthlyExpenses, transactions, savingsContributions };
    },
  });
}

export function useTrendData(anchorMonthKey: string, months = 6) {
  const { user } = useAuth();
  const userId = user?.id;
  const monthKeys = getRecentMonthKeys(anchorMonthKey, months);

  return useQuery({
    queryKey: ['trends', userId, anchorMonthKey, months],
    enabled: Boolean(userId),
    queryFn: async () => {
      if (!userId) throw new Error('Not authenticated');
      const [transactions, contributions] = await Promise.all([
        fetchTransactions(userId, monthKeys),
        fetchSavingsContributions(userId, monthKeys),
      ]);
      return { monthKeys, transactions, contributions };
    },
  });
}

export function useAllTransactions() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['transactions-all', userId],
    enabled: Boolean(userId),
    queryFn: () => fetchTransactions(userId!),
  });
}

export function useExpenseItemPayments(monthlyExpenseId: string | null) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['expense-item-payments', userId, monthlyExpenseId],
    enabled: Boolean(userId && monthlyExpenseId),
    queryFn: () => fetchExpenseItemPayments(userId!, monthlyExpenseId!),
  });
}

export function useProfileQuery() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['profile', userId],
    enabled: Boolean(userId),
    queryFn: () => fetchProfile(userId!),
  });
}

export function useIncomeSourcesQuery() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['income-sources', userId],
    enabled: Boolean(userId),
    queryFn: () => fetchIncomeSources(userId!),
  });
}

export function useCategoriesQuery() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['categories', userId],
    enabled: Boolean(userId),
    queryFn: () => fetchCategories(userId!),
  });
}

export function useRecurringExpensesQuery() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['recurring-expenses', userId],
    enabled: Boolean(userId),
    queryFn: () => fetchRecurringExpenses(userId!),
  });
}

export function useSavingsData() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['savings', userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const [goals, contributions] = await Promise.all([
        fetchSavingsGoals(userId!),
        fetchSavingsContributions(userId!),
      ]);
      return { goals, contributions };
    },
  });
}

export function useLoansData() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['loans', userId],
    enabled: Boolean(userId),
    queryFn: () => fetchLoans(userId!),
  });
}

export function useLoanRepayments(loanId: string | null) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['loan-repayments', userId, loanId],
    enabled: Boolean(userId && loanId),
    queryFn: () => fetchLoanRepayments(userId!, loanId!),
  });
}

export function useTodoItemsQuery() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['todo-items', userId],
    enabled: Boolean(userId),
    queryFn: () => fetchTodoItems(userId!),
  });
}

export function useFinanceMutations() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const invalidateFinance = () => {
    qc.invalidateQueries({ queryKey: ['dashboard-period'] });
    qc.invalidateQueries({ queryKey: ['monthly-plan'] });
    qc.invalidateQueries({ queryKey: ['trends'] });
    qc.invalidateQueries({ queryKey: ['transactions-all'] });
    qc.invalidateQueries({ queryKey: ['expense-item-payments'] });
    qc.invalidateQueries({ queryKey: ['savings'] });
    qc.invalidateQueries({ queryKey: ['recurring-expenses'] });
    qc.invalidateQueries({ queryKey: ['loans'] });
    qc.invalidateQueries({ queryKey: ['loan-repayments'] });
    qc.invalidateQueries({ queryKey: ['todo-items'] });
  };

  return {
    recordPayment: useMutation({
      mutationFn: recordMonthlyExpensePayment,
      onSuccess: invalidateFinance,
    }),
    createMonthlyExpense: useMutation({
      mutationFn: (payload: Parameters<typeof createMonthlyExpense>[1]) =>
        createMonthlyExpense(user!.id, payload),
      onSuccess: invalidateFinance,
    }),
    updateMonthlyExpense: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: string;
        payload: Parameters<typeof updateMonthlyExpense>[2];
      }) => updateMonthlyExpense(user!.id, id, payload),
      onSuccess: invalidateFinance,
    }),
    deleteMonthlyExpense: useMutation({
      mutationFn: (id: string) => deleteMonthlyExpense(user!.id, id),
      onSuccess: invalidateFinance,
    }),
    createTransaction: useMutation({
      mutationFn: (payload: Parameters<typeof createTransaction>[1]) =>
        createTransaction(user!.id, payload),
      onSuccess: invalidateFinance,
    }),
    deleteTransaction: useMutation({
      mutationFn: (id: string) => deleteTransactionAtomic(id),
      onSuccess: invalidateFinance,
    }),
    upsertIncomeSource: useMutation({
      mutationFn: (payload: Parameters<typeof upsertIncomeSource>[1]) =>
        upsertIncomeSource(user!.id, payload),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['income-sources'] });
        invalidateFinance();
      },
    }),
    deleteIncomeSource: useMutation({
      mutationFn: (id: string) => deleteIncomeSource(user!.id, id),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['income-sources'] });
        invalidateFinance();
      },
    }),
    createCategory: useMutation({
      mutationFn: (payload: Parameters<typeof createCategory>[1]) =>
        createCategory(user!.id, payload),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['categories'] });
      },
    }),
    updateCategory: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: string;
        payload: Parameters<typeof updateCategory>[2];
      }) => updateCategory(user!.id, id, payload),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['categories'] });
        qc.invalidateQueries({ queryKey: ['recurring-expenses'] });
      },
    }),
    deleteCategory: useMutation({
      mutationFn: (id: string) => deleteCategory(user!.id, id),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['categories'] });
        qc.invalidateQueries({ queryKey: ['recurring-expenses'] });
      },
    }),
    upsertRecurringExpense: useMutation({
      mutationFn: (payload: Parameters<typeof upsertRecurringExpense>[1]) =>
        upsertRecurringExpense(user!.id, payload),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['recurring-expenses'] });
        invalidateFinance();
      },
    }),
    deleteRecurringExpense: useMutation({
      mutationFn: (id: string) => deleteRecurringExpense(user!.id, id),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['recurring-expenses'] });
        invalidateFinance();
      },
    }),
    upsertSavingsGoal: useMutation({
      mutationFn: (payload: Parameters<typeof upsertSavingsGoal>[1]) =>
        upsertSavingsGoal(user!.id, payload),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['savings'] });
      },
    }),
    deleteSavingsGoal: useMutation({
      mutationFn: (id: string) => deleteSavingsGoal(user!.id, id),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['savings'] });
      },
    }),
    createSavingsContribution: useMutation({
      mutationFn: (payload: Parameters<typeof createSavingsContribution>[1]) =>
        createSavingsContribution(user!.id, payload),
      onSuccess: invalidateFinance,
    }),
    deleteSavingsContribution: useMutation({
      mutationFn: (id: string) => deleteSavingsContribution(user!.id, id),
      onSuccess: invalidateFinance,
    }),
    updateProfile: useMutation({
      mutationFn: (payload: Parameters<typeof updateProfile>[1]) =>
        updateProfile(user!.id, payload),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['profile'] });
      },
    }),
    upsertLoan: useMutation({
      mutationFn: (payload: Parameters<typeof upsertLoan>[1]) => upsertLoan(user!.id, payload),
      onSuccess: invalidateFinance,
    }),
    deleteLoan: useMutation({
      mutationFn: (id: string) => deleteLoan(user!.id, id),
      onSuccess: invalidateFinance,
    }),
    recordLoanRepayment: useMutation({
      mutationFn: recordLoanRepayment,
      onSuccess: invalidateFinance,
    }),
    deleteLoanRepayment: useMutation({
      mutationFn: (repaymentId: string) => deleteLoanRepaymentAtomic(repaymentId),
      onSuccess: invalidateFinance,
    }),
    createTodoItem: useMutation({
      mutationFn: (name: string) => createTodoItem(user!.id, name),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['todo-items'] });
      },
    }),
    completeTodoItem: useMutation({
      mutationFn: completeTodoItem,
      onSuccess: invalidateFinance,
    }),
    reopenTodoItem: useMutation({
      mutationFn: (todoId: string) => reopenTodoItem(todoId),
      onSuccess: invalidateFinance,
    }),
    deleteTodoItem: useMutation({
      mutationFn: (id: string) => deleteTodoItem(user!.id, id),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['todo-items'] });
      },
    }),
  };
}

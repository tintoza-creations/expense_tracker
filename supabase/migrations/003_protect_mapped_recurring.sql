-- 003_protect_mapped_recurring.sql
-- Prevent deleting recurring_expenses templates that are mapped to any monthly_expenses row.

ALTER TABLE public.monthly_expenses
  DROP CONSTRAINT IF EXISTS monthly_expenses_recurring_expense_id_fkey;

ALTER TABLE public.monthly_expenses
  ADD CONSTRAINT monthly_expenses_recurring_expense_id_fkey
  FOREIGN KEY (recurring_expense_id)
  REFERENCES public.recurring_expenses(id)
  ON DELETE RESTRICT;

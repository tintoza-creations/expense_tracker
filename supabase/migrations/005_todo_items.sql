-- 005_todo_items.sql
-- Personal To Do list inside Settings with optional spending completion into monthly_expenses.

CREATE TABLE IF NOT EXISTS public.todo_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  spent_amount NUMERIC(12,2) CHECK (spent_amount IS NULL OR spent_amount >= 0),
  category_id UUID REFERENCES public.expense_categories(id) ON DELETE SET NULL,
  monthly_expense_id UUID REFERENCES public.monthly_expenses(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_todo_items_user_id ON public.todo_items(user_id);

DROP TRIGGER IF EXISTS trg_todo_items_updated_at ON public.todo_items;
CREATE TRIGGER trg_todo_items_updated_at
  BEFORE UPDATE ON public.todo_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.todo_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "todo_items_own_all" ON public.todo_items;
CREATE POLICY "todo_items_own_all" ON public.todo_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Complete a To Do item and optionally record spending in monthly_expenses + transactions
CREATE OR REPLACE FUNCTION public.complete_todo_item(
  p_todo_id UUID,
  p_spent_amount NUMERIC(12,2) DEFAULT 0,
  p_category_id UUID DEFAULT NULL,
  p_month_key TEXT DEFAULT NULL,
  p_occurred_at TIMESTAMPTZ DEFAULT NOW(),
  p_notes TEXT DEFAULT NULL
)
RETURNS public.todo_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_todo public.todo_items;
  v_ts TIMESTAMPTZ := COALESCE(p_occurred_at, NOW());
  v_month_key TEXT := COALESCE(p_month_key, to_char(v_ts AT TIME ZONE 'UTC', 'YYYY-MM'));
  v_budget_id UUID;
  v_cat_name TEXT := 'Other';
  v_cat_color TEXT := '#c026d3';
  v_monthly_expense_id UUID := NULL;
  v_amount NUMERIC(12,2) := COALESCE(p_spent_amount, 0);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_amount < 0 THEN
    RAISE EXCEPTION 'Spent amount cannot be negative';
  END IF;

  SELECT * INTO v_todo
  FROM public.todo_items
  WHERE id = p_todo_id
    AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'To Do item not found';
  END IF;

  IF v_amount > 0 THEN
    v_budget_id := public.generate_monthly_plan(v_uid, v_month_key);

    IF p_category_id IS NOT NULL THEN
      SELECT name, color
      INTO v_cat_name, v_cat_color
      FROM public.expense_categories
      WHERE id = p_category_id AND user_id = v_uid;

      v_cat_name := COALESCE(v_cat_name, 'Other');
      v_cat_color := COALESCE(v_cat_color, '#c026d3');
    END IF;

    INSERT INTO public.monthly_expenses (
      user_id,
      monthly_budget_id,
      recurring_expense_id,
      category_id,
      category_name,
      category_color,
      month_key,
      title,
      planned_amount,
      paid_amount,
      status,
      due_date,
      last_paid_at,
      notes
    )
    VALUES (
      v_uid,
      v_budget_id,
      NULL,
      p_category_id,
      v_cat_name,
      v_cat_color,
      v_month_key,
      v_todo.name,
      v_amount,
      v_amount,
      'paid',
      (v_ts AT TIME ZONE 'UTC')::DATE,
      v_ts,
      COALESCE(p_notes, 'Completed from Settings To Do')
    )
    RETURNING id INTO v_monthly_expense_id;

    INSERT INTO public.transactions (
      user_id,
      month_key,
      type,
      category_id,
      category_name,
      monthly_expense_id,
      title,
      amount,
      occurred_at,
      notes
    )
    VALUES (
      v_uid,
      v_month_key,
      'expense',
      p_category_id,
      v_cat_name,
      v_monthly_expense_id,
      v_todo.name,
      v_amount,
      v_ts,
      COALESCE(p_notes, 'Completed from Settings To Do')
    );
  END IF;

  UPDATE public.todo_items
  SET
    is_completed = TRUE,
    spent_amount = CASE WHEN v_amount > 0 THEN v_amount ELSE NULL END,
    category_id = CASE WHEN v_amount > 0 THEN p_category_id ELSE NULL END,
    monthly_expense_id = v_monthly_expense_id,
    completed_at = v_ts,
    notes = p_notes
  WHERE id = v_todo.id
  RETURNING * INTO v_todo;

  RETURN v_todo;
END;
$$;

-- Reopen a completed To Do item and remove any linked auto-created expense
CREATE OR REPLACE FUNCTION public.reopen_todo_item(
  p_todo_id UUID
)
RETURNS public.todo_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_todo public.todo_items;
  v_linked_expense_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_todo
  FROM public.todo_items
  WHERE id = p_todo_id
    AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'To Do item not found';
  END IF;

  v_linked_expense_id := v_todo.monthly_expense_id;

  UPDATE public.todo_items
  SET
    is_completed = FALSE,
    spent_amount = NULL,
    category_id = NULL,
    monthly_expense_id = NULL,
    completed_at = NULL,
    notes = NULL
  WHERE id = v_todo.id
  RETURNING * INTO v_todo;

  IF v_linked_expense_id IS NOT NULL THEN
    DELETE FROM public.transactions
    WHERE monthly_expense_id = v_linked_expense_id
      AND user_id = v_uid;

    DELETE FROM public.monthly_expenses
    WHERE id = v_linked_expense_id
      AND user_id = v_uid;
  END IF;

  RETURN v_todo;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_todo_item(UUID, NUMERIC, UUID, TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reopen_todo_item(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.complete_todo_item(UUID, NUMERIC, UUID, TEXT, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reopen_todo_item(UUID) TO authenticated;

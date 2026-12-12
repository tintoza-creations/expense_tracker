-- 006_todo_map_existing_expense.sql
-- Allow completing a To Do item by mapping its spending to an existing monthly_expenses row
-- or creating a new monthly_expenses item.

ALTER TABLE public.todo_items
  ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_new_expense BOOLEAN NOT NULL DEFAULT TRUE;

DROP FUNCTION IF EXISTS public.complete_todo_item(UUID, NUMERIC, UUID, TEXT, TIMESTAMPTZ, TEXT);

CREATE OR REPLACE FUNCTION public.complete_todo_item(
  p_todo_id UUID,
  p_spent_amount NUMERIC(12,2) DEFAULT 0,
  p_category_id UUID DEFAULT NULL,
  p_month_key TEXT DEFAULT NULL,
  p_occurred_at TIMESTAMPTZ DEFAULT NOW(),
  p_notes TEXT DEFAULT NULL,
  p_target_monthly_expense_id UUID DEFAULT NULL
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
  v_cat_id UUID := p_category_id;
  v_cat_name TEXT := 'Other';
  v_cat_color TEXT := '#c026d3';
  v_monthly_expense_id UUID := NULL;
  v_txn_id UUID := NULL;
  v_created_new BOOLEAN := TRUE;
  v_amount NUMERIC(12,2) := COALESCE(p_spent_amount, 0);
  v_target public.monthly_expenses;
  v_total_paid NUMERIC(12,2);
  v_new_status TEXT;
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
    IF p_target_monthly_expense_id IS NOT NULL THEN
      SELECT * INTO v_target
      FROM public.monthly_expenses
      WHERE id = p_target_monthly_expense_id
        AND user_id = v_uid
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected monthly expense not found';
      END IF;

      v_created_new := FALSE;
      v_monthly_expense_id := v_target.id;
      v_month_key := v_target.month_key;
      v_cat_id := v_target.category_id;
      v_cat_name := v_target.category_name;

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
        v_cat_id,
        v_cat_name,
        v_monthly_expense_id,
        v_todo.name,
        v_amount,
        v_ts,
        COALESCE(p_notes, 'From To Do mapped to ' || v_target.title)
      )
      RETURNING id INTO v_txn_id;

      SELECT COALESCE(SUM(amount), 0.00)
      INTO v_total_paid
      FROM public.transactions
      WHERE monthly_expense_id = v_target.id
        AND user_id = v_uid
        AND type = 'expense';

      IF v_total_paid <= 0 THEN
        v_new_status := 'pending';
      ELSIF v_total_paid >= v_target.planned_amount THEN
        v_new_status := 'paid';
      ELSE
        v_new_status := 'partial';
      END IF;

      UPDATE public.monthly_expenses
      SET
        paid_amount = v_total_paid,
        status = v_new_status,
        last_paid_at = v_ts
      WHERE id = v_target.id;
    ELSE
      v_created_new := TRUE;
      v_budget_id := public.generate_monthly_plan(v_uid, v_month_key);

      IF v_cat_id IS NOT NULL THEN
        SELECT name, color
        INTO v_cat_name, v_cat_color
        FROM public.expense_categories
        WHERE id = v_cat_id AND user_id = v_uid;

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
        v_cat_id,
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
        v_cat_id,
        v_cat_name,
        v_monthly_expense_id,
        v_todo.name,
        v_amount,
        v_ts,
        COALESCE(p_notes, 'Completed from Settings To Do')
      )
      RETURNING id INTO v_txn_id;
    END IF;
  END IF;

  UPDATE public.todo_items
  SET
    is_completed = TRUE,
    spent_amount = CASE WHEN v_amount > 0 THEN v_amount ELSE NULL END,
    category_id = CASE WHEN v_amount > 0 THEN v_cat_id ELSE NULL END,
    monthly_expense_id = v_monthly_expense_id,
    transaction_id = v_txn_id,
    created_new_expense = v_created_new,
    completed_at = v_ts,
    notes = p_notes
  WHERE id = v_todo.id
  RETURNING * INTO v_todo;

  RETURN v_todo;
END;
$$;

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
  v_linked_txn_id UUID;
  v_created_new BOOLEAN;
  v_target public.monthly_expenses;
  v_total_paid NUMERIC(12,2);
  v_last_paid TIMESTAMPTZ;
  v_new_status TEXT;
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
  v_linked_txn_id := v_todo.transaction_id;
  v_created_new := COALESCE(v_todo.created_new_expense, TRUE);

  UPDATE public.todo_items
  SET
    is_completed = FALSE,
    spent_amount = NULL,
    category_id = NULL,
    monthly_expense_id = NULL,
    transaction_id = NULL,
    created_new_expense = TRUE,
    completed_at = NULL,
    notes = NULL
  WHERE id = v_todo.id
  RETURNING * INTO v_todo;

  IF v_linked_expense_id IS NOT NULL THEN
    IF v_created_new THEN
      DELETE FROM public.transactions
      WHERE monthly_expense_id = v_linked_expense_id
        AND user_id = v_uid;

      DELETE FROM public.monthly_expenses
      WHERE id = v_linked_expense_id
        AND user_id = v_uid;
    ELSE
      IF v_linked_txn_id IS NOT NULL THEN
        DELETE FROM public.transactions
        WHERE id = v_linked_txn_id
          AND user_id = v_uid;
      END IF;

      SELECT * INTO v_target
      FROM public.monthly_expenses
      WHERE id = v_linked_expense_id
        AND user_id = v_uid
      FOR UPDATE;

      IF FOUND THEN
        SELECT COALESCE(SUM(amount), 0.00), MAX(occurred_at)
        INTO v_total_paid, v_last_paid
        FROM public.transactions
        WHERE monthly_expense_id = v_target.id
          AND user_id = v_uid
          AND type = 'expense';

        IF v_total_paid <= 0 THEN
          v_new_status := 'pending';
        ELSIF v_total_paid >= v_target.planned_amount THEN
          v_new_status := 'paid';
        ELSE
          v_new_status := 'partial';
        END IF;

        UPDATE public.monthly_expenses
        SET
          paid_amount = v_total_paid,
          status = v_new_status,
          last_paid_at = v_last_paid
        WHERE id = v_target.id;
      END IF;
    END IF;
  END IF;

  RETURN v_todo;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_todo_item(UUID, NUMERIC, UUID, TEXT, TIMESTAMPTZ, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_todo_item(UUID, NUMERIC, UUID, TEXT, TIMESTAMPTZ, TEXT, UUID) TO authenticated;

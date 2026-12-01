-- 002_functions_and_rls.sql
-- Row Level Security policies, default onboarding seed, idempotent monthly generation,
-- and atomic multi-record financial transaction functions.

-- =====================================================================
-- 1. Enable RLS on every user-owned table
-- =====================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.income_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_contributions ENABLE ROW LEVEL SECURITY;

-- Policies: users can only access and mutate their own records
CREATE POLICY "profiles_own_all" ON public.profiles
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "income_sources_own_all" ON public.income_sources
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "expense_categories_own_all" ON public.expense_categories
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "recurring_expenses_own_all" ON public.recurring_expenses
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "monthly_budgets_own_all" ON public.monthly_budgets
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "monthly_expenses_own_all" ON public.monthly_expenses
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "transactions_own_all" ON public.transactions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "savings_goals_own_all" ON public.savings_goals
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "savings_contributions_own_all" ON public.savings_contributions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- =====================================================================
-- 2. Initialize default profile, salary, categories, and recurring templates
--    Idempotent: only seeds once per user (checked via initialized_defaults)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.initialize_user_defaults(
  p_user_id UUID DEFAULT auth.uid(),
  p_full_name TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_already_init BOOLEAN;
  v_cat_rent UUID;
  v_cat_travel UUID;
  v_cat_personal UUID;
  v_cat_food UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User ID is required';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  INSERT INTO public.profiles (id, user_id, full_name, currency, locale, timezone)
  VALUES (p_user_id, p_user_id, p_full_name, 'INR', 'en-IN', 'Asia/Kolkata')
  ON CONFLICT (id) DO NOTHING;

  SELECT initialized_defaults INTO v_already_init
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF COALESCE(v_already_init, FALSE) THEN
    RETURN;
  END IF;

  -- Default Expense Categories
  INSERT INTO public.expense_categories (user_id, name, color, icon, is_default)
  VALUES
    (p_user_id, 'Rent', '#c026d3', 'home', TRUE),
    (p_user_id, 'Travel', '#db2777', 'car', TRUE),
    (p_user_id, 'Personal', '#9333ea', 'sparkles', TRUE),
    (p_user_id, 'Food', '#e11d48', 'utensils', TRUE),
    (p_user_id, 'Utilities', '#7c3aed', 'zap', TRUE),
    (p_user_id, 'Shopping', '#ec4899', 'shopping-bag', TRUE),
    (p_user_id, 'Health', '#10b981', 'heart-pulse', TRUE),
    (p_user_id, 'Other', '#64748b', 'tag', TRUE)
  ON CONFLICT (user_id, name) DO NOTHING;

  SELECT id INTO v_cat_rent FROM public.expense_categories WHERE user_id = p_user_id AND name = 'Rent';
  SELECT id INTO v_cat_travel FROM public.expense_categories WHERE user_id = p_user_id AND name = 'Travel';
  SELECT id INTO v_cat_personal FROM public.expense_categories WHERE user_id = p_user_id AND name = 'Personal';
  SELECT id INTO v_cat_food FROM public.expense_categories WHERE user_id = p_user_id AND name = 'Food';

  -- Default Salary (₹25,000) if user has no income sources yet
  IF NOT EXISTS (SELECT 1 FROM public.income_sources WHERE user_id = p_user_id) THEN
    INSERT INTO public.income_sources (user_id, name, amount, frequency, is_salary, is_active, notes)
    VALUES (p_user_id, 'Monthly Salary', 25000.00, 'monthly', TRUE, TRUE, 'Primary monthly salary');
  END IF;

  -- Default Recurring Expenses (PG Rent ₹8,500, Travel ₹2,000, Dance Class ₹3,500, Food ₹3,000)
  IF NOT EXISTS (SELECT 1 FROM public.recurring_expenses WHERE user_id = p_user_id) THEN
    INSERT INTO public.recurring_expenses (user_id, category_id, name, amount, due_day, is_active, notes)
    VALUES
      (p_user_id, v_cat_rent, 'PG Rent', 8500.00, 5, TRUE, 'Monthly PG accommodation rent'),
      (p_user_id, v_cat_travel, 'Travel', 2000.00, 10, TRUE, 'Monthly commute and travel'),
      (p_user_id, v_cat_personal, 'Dance Class', 3500.00, 7, TRUE, 'Monthly dance class fee'),
      (p_user_id, v_cat_food, 'Food', 3000.00, 15, TRUE, 'Monthly food & groceries');
  END IF;

  -- Default Savings Goal
  IF NOT EXISTS (SELECT 1 FROM public.savings_goals WHERE user_id = p_user_id) THEN
    INSERT INTO public.savings_goals (user_id, name, target_amount, monthly_target, color, is_active, notes)
    VALUES (p_user_id, 'Emergency Fund', 100000.00, 5000.00, '#c026d3', TRUE, '6-month safety cushion');
  END IF;

  UPDATE public.profiles
  SET initialized_defaults = TRUE
  WHERE id = p_user_id;
END;
$$;

-- Trigger on auth.users signup so new users automatically get defaults
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.initialize_user_defaults(
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(NEW.email, '@', 1))
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =====================================================================
-- 3. Idempotent monthly plan generator: generate_monthly_plan(p_user_id, p_month)
--    - Creates monthly_budgets row if missing with planned income snapshot
--    - Generates monthly_expenses rows from active recurring_expenses
--    - Never overwrites existing paid statuses or historical records
--    - Duplicate generation prevented by uq_monthly_expenses_recurring
-- =====================================================================
CREATE OR REPLACE FUNCTION public.generate_monthly_plan(
  p_user_id UUID,
  p_month TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_budget_id UUID;
  v_month_start DATE;
  v_month_end DATE;
  v_planned_income NUMERIC(12,2);
  v_income_snapshot JSONB;
  v_days_in_month INTEGER;
  v_rec RECORD;
  v_due_date DATE;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User ID is required';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_month IS NULL OR p_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month format. Expected YYYY-MM, got %', p_month;
  END IF;

  v_month_start := to_date(p_month || '-01', 'YYYY-MM-DD');
  v_month_end := (v_month_start + INTERVAL '1 month - 1 day')::DATE;
  v_days_in_month := EXTRACT(DAY FROM v_month_end)::INTEGER;

  -- Ensure defaults exist if user signed up before migration
  PERFORM public.initialize_user_defaults(p_user_id, NULL);

  -- Snapshot active monthly income templates
  SELECT
    COALESCE(SUM(amount), 0.00),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'income_source_id', id,
          'name', name,
          'amount', amount,
          'is_salary', is_salary
        )
        ORDER BY is_salary DESC, created_at ASC
      ),
      '[]'::jsonb
    )
  INTO v_planned_income, v_income_snapshot
  FROM public.income_sources
  WHERE user_id = p_user_id
    AND is_active = TRUE
    AND frequency = 'monthly';

  -- Insert monthly_budgets only if it does not already exist (preserve historical snapshots)
  INSERT INTO public.monthly_budgets (
    user_id,
    month_key,
    month_start,
    planned_income,
    planned_income_snapshot
  )
  VALUES (
    p_user_id,
    p_month,
    v_month_start,
    v_planned_income,
    v_income_snapshot
  )
  ON CONFLICT (user_id, month_key) DO NOTHING;

  SELECT id INTO v_budget_id
  FROM public.monthly_budgets
  WHERE user_id = p_user_id AND month_key = p_month;

  -- Generate recurring expense snapshots (never overwrites existing rows)
  FOR v_rec IN
    SELECT
      re.id AS recurring_id,
      re.category_id,
      COALESCE(ec.name, 'Uncategorized') AS category_name,
      COALESCE(ec.color, '#c026d3') AS category_color,
      re.name,
      re.amount,
      re.due_day,
      re.notes
    FROM public.recurring_expenses re
    LEFT JOIN public.expense_categories ec ON ec.id = re.category_id
    WHERE re.user_id = p_user_id
      AND re.is_active = TRUE
  LOOP
    v_due_date := make_date(
      EXTRACT(YEAR FROM v_month_start)::INTEGER,
      EXTRACT(MONTH FROM v_month_start)::INTEGER,
      LEAST(GREATEST(v_rec.due_day, 1), v_days_in_month)
    );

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
      notes
    )
    VALUES (
      p_user_id,
      v_budget_id,
      v_rec.recurring_id,
      v_rec.category_id,
      v_rec.category_name,
      v_rec.category_color,
      p_month,
      v_rec.name,
      v_rec.amount,
      0.00,
      'pending',
      v_due_date,
      v_rec.notes
    )
    ON CONFLICT (user_id, month_key, recurring_expense_id) DO NOTHING;
  END LOOP;

  RETURN v_budget_id;
END;
$$;

-- =====================================================================
-- 4. Atomic payment recording for a monthly checklist item
--    Creates a transaction row AND updates monthly_expenses in one DB txn.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.record_monthly_expense_payment(
  p_monthly_expense_id UUID,
  p_amount NUMERIC(12,2),
  p_occurred_at TIMESTAMPTZ DEFAULT NOW(),
  p_notes TEXT DEFAULT NULL
)
RETURNS public.monthly_expenses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_item public.monthly_expenses;
  v_total_paid NUMERIC(12,2);
  v_new_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  SELECT * INTO v_item
  FROM public.monthly_expenses
  WHERE id = p_monthly_expense_id
    AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Monthly expense item not found';
  END IF;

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
    v_item.month_key,
    'expense',
    v_item.category_id,
    v_item.category_name,
    v_item.id,
    v_item.title,
    p_amount,
    COALESCE(p_occurred_at, NOW()),
    p_notes
  );

  SELECT COALESCE(SUM(amount), 0.00)
  INTO v_total_paid
  FROM public.transactions
  WHERE monthly_expense_id = v_item.id
    AND user_id = v_uid
    AND type = 'expense';

  IF v_total_paid <= 0 THEN
    v_new_status := 'pending';
  ELSIF v_total_paid >= v_item.planned_amount THEN
    v_new_status := 'paid';
  ELSE
    v_new_status := 'partial';
  END IF;

  UPDATE public.monthly_expenses
  SET
    paid_amount = v_total_paid,
    status = v_new_status,
    last_paid_at = COALESCE(p_occurred_at, NOW())
  WHERE id = v_item.id
  RETURNING * INTO v_item;

  RETURN v_item;
END;
$$;

-- =====================================================================
-- 5. Atomic transaction deletion (keeps linked monthly_expenses synced)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.delete_transaction_atomic(
  p_transaction_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_txn public.transactions;
  v_item public.monthly_expenses;
  v_total_paid NUMERIC(12,2);
  v_last_paid TIMESTAMPTZ;
  v_new_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_txn
  FROM public.transactions
  WHERE id = p_transaction_id
    AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found';
  END IF;

  DELETE FROM public.transactions WHERE id = v_txn.id;

  IF v_txn.monthly_expense_id IS NOT NULL THEN
    SELECT * INTO v_item
    FROM public.monthly_expenses
    WHERE id = v_txn.monthly_expense_id
      AND user_id = v_uid
    FOR UPDATE;

    IF FOUND THEN
      SELECT
        COALESCE(SUM(amount), 0.00),
        MAX(occurred_at)
      INTO v_total_paid, v_last_paid
      FROM public.transactions
      WHERE monthly_expense_id = v_item.id
        AND user_id = v_uid
        AND type = 'expense';

      IF v_total_paid <= 0 THEN
        v_new_status := 'pending';
      ELSIF v_total_paid >= v_item.planned_amount THEN
        v_new_status := 'paid';
      ELSE
        v_new_status := 'partial';
      END IF;

      UPDATE public.monthly_expenses
      SET
        paid_amount = v_total_paid,
        status = v_new_status,
        last_paid_at = v_last_paid
      WHERE id = v_item.id;
    END IF;
  END IF;
END;
$$;

-- Restrict RPC permissions
REVOKE ALL ON FUNCTION public.initialize_user_defaults(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.generate_monthly_plan(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_monthly_expense_payment(UUID, NUMERIC, TIMESTAMPTZ, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_transaction_atomic(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.initialize_user_defaults(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_monthly_plan(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_monthly_expense_payment(UUID, NUMERIC, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_transaction_atomic(UUID) TO authenticated;

-- 004_lending_tracker.sql
-- Track money given to others (person_loans) and partial/full repayments (loan_repayments).

CREATE TABLE IF NOT EXISTS public.person_loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month_key TEXT NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  person_name TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  returned_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (returned_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'returned')),
  given_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_date DATE,
  last_returned_at TIMESTAMPTZ,
  affects_balance BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_person_loans_user_id ON public.person_loans(user_id);
CREATE INDEX IF NOT EXISTS idx_person_loans_user_month ON public.person_loans(user_id, month_key);

DROP TRIGGER IF EXISTS trg_person_loans_updated_at ON public.person_loans;
CREATE TRIGGER trg_person_loans_updated_at
  BEFORE UPDATE ON public.person_loans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.loan_repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  loan_id UUID NOT NULL REFERENCES public.person_loans(id) ON DELETE CASCADE,
  month_key TEXT NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  returned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loan_repayments_user_month ON public.loan_repayments(user_id, month_key);
CREATE INDEX IF NOT EXISTS idx_loan_repayments_loan_id ON public.loan_repayments(loan_id);

DROP TRIGGER IF EXISTS trg_loan_repayments_updated_at ON public.loan_repayments;
CREATE TRIGGER trg_loan_repayments_updated_at
  BEFORE UPDATE ON public.loan_repayments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS
ALTER TABLE public.person_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_repayments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "person_loans_own_all" ON public.person_loans;
CREATE POLICY "person_loans_own_all" ON public.person_loans
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "loan_repayments_own_all" ON public.loan_repayments;
CREATE POLICY "loan_repayments_own_all" ON public.loan_repayments
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Atomic repayment recording
CREATE OR REPLACE FUNCTION public.record_loan_repayment(
  p_loan_id UUID,
  p_amount NUMERIC(12,2),
  p_returned_at TIMESTAMPTZ DEFAULT NOW(),
  p_notes TEXT DEFAULT NULL,
  p_month_key TEXT DEFAULT NULL
)
RETURNS public.person_loans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_loan public.person_loans;
  v_ts TIMESTAMPTZ := COALESCE(p_returned_at, NOW());
  v_month_key TEXT := COALESCE(p_month_key, to_char(v_ts AT TIME ZONE 'UTC', 'YYYY-MM'));
  v_total_returned NUMERIC(12,2);
  v_new_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Repayment amount must be greater than zero';
  END IF;

  SELECT * INTO v_loan
  FROM public.person_loans
  WHERE id = p_loan_id
    AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Record not found';
  END IF;

  INSERT INTO public.loan_repayments (
    user_id,
    loan_id,
    month_key,
    amount,
    returned_at,
    notes
  )
  VALUES (
    v_uid,
    v_loan.id,
    v_month_key,
    p_amount,
    v_ts,
    p_notes
  );

  SELECT COALESCE(SUM(amount), 0.00)
  INTO v_total_returned
  FROM public.loan_repayments
  WHERE loan_id = v_loan.id
    AND user_id = v_uid;

  IF v_total_returned <= 0 THEN
    v_new_status := 'pending';
  ELSIF v_total_returned >= v_loan.amount THEN
    v_new_status := 'returned';
  ELSE
    v_new_status := 'partial';
  END IF;

  UPDATE public.person_loans
  SET
    returned_amount = v_total_returned,
    status = v_new_status,
    last_returned_at = v_ts
  WHERE id = v_loan.id
  RETURNING * INTO v_loan;

  RETURN v_loan;
END;
$$;

-- Atomic repayment reversal
CREATE OR REPLACE FUNCTION public.delete_loan_repayment_atomic(
  p_repayment_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rep public.loan_repayments;
  v_loan public.person_loans;
  v_total_returned NUMERIC(12,2);
  v_last_returned TIMESTAMPTZ;
  v_new_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_rep
  FROM public.loan_repayments
  WHERE id = p_repayment_id
    AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repayment record not found';
  END IF;

  DELETE FROM public.loan_repayments WHERE id = v_rep.id;

  SELECT * INTO v_loan
  FROM public.person_loans
  WHERE id = v_rep.loan_id
    AND user_id = v_uid
  FOR UPDATE;

  IF FOUND THEN
    SELECT
      COALESCE(SUM(amount), 0.00),
      MAX(returned_at)
    INTO v_total_returned, v_last_returned
    FROM public.loan_repayments
    WHERE loan_id = v_loan.id
      AND user_id = v_uid;

    IF v_total_returned <= 0 THEN
      v_new_status := 'pending';
    ELSIF v_total_returned >= v_loan.amount THEN
      v_new_status := 'returned';
    ELSE
      v_new_status := 'partial';
    END IF;

    UPDATE public.person_loans
    SET
      returned_amount = v_total_returned,
      status = v_new_status,
      last_returned_at = v_last_returned
    WHERE id = v_loan.id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.record_loan_repayment(UUID, NUMERIC, TIMESTAMPTZ, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_loan_repayment_atomic(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.record_loan_repayment(UUID, NUMERIC, TIMESTAMPTZ, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_loan_repayment_atomic(UUID) TO authenticated;

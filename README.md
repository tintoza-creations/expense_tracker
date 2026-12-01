# My Expense Tracker

A personal finance management Progressive Web App (PWA) built with **React + TypeScript + Vite + Tailwind CSS + Shadcn UI + Recharts + Supabase + Vercel** in a Magenta theme.

## Features

- **Dashboard**: Real-time metrics for Received Income, Actual Expenses, Total Savings, Available Balance (`Income - Actual Expenses - Savings`), Pending Payments, Category Breakdown donut chart, 6-month Income vs Expense chart, and Monthly Savings Trend.
- **Monthly Plan**: Idempotent monthly plan generation (`generate_monthly_plan`) that snapshots active salary and recurring expenses (`PG Rent ₹8,500`, `Travel ₹2,000`, `Dance Class ₹3,500`, `Food ₹3,000`) without altering historical months. Supports full & partial payments, payment history, and per-payment reversal.
- **Transactions**: Unified history across income, expense payments, and savings deposits with filtering and search.
- **Savings**: Monthly savings targets, goal progress tracking, and actual contribution logging.
- **Settings**: Editable salary & income sources, recurring expense templates, custom categories with colors, and account profile/security.
- **PWA**: Installable on mobile & desktop (`My Expense Tracker` / `Expenses`), offline fallback screen, and `NetworkOnly` service worker rule for Supabase APIs so financial data is never cached in service-worker storage.

---

## Local Setup

1. **Install dependencies**

```bash
npm install
```

2. **Create Supabase project & run database migrations**

In the [Supabase Dashboard](https://supabase.com/dashboard), create a new project and open the **SQL Editor**. Run the two migration files in order:
- `supabase/migrations/001_initial_schema.sql`
- `supabase/migrations/002_functions_and_rls.sql`

This creates all 9 tables (`profiles`, `income_sources`, `expense_categories`, `recurring_expenses`, `monthly_budgets`, `monthly_expenses`, `transactions`, `savings_goals`, `savings_contributions`), enables Row Level Security (`auth.uid() = user_id`), seeds default salary & recurring templates on user signup, and installs atomic RPC functions.

3. **Configure environment variables**

Copy `.env.example` to `.env.local` and fill in your Supabase **Project URL** and **Publishable Key**:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

> Never put `service_role` or secret keys in frontend code.

4. **Start development server**

```bash
npm run dev
```

5. **Run verification checks**

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

---

## Vercel Deployment

`vercel.json` is pre-configured with SPA route rewrites for React Router:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

1. Push this repository to GitHub.
2. Import the repository in the [Vercel Dashboard](https://vercel.com/dashboard) using the **Vite** preset (`npm run build`, output directory `dist`).
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel Project Settings -> Environment Variables.
4. Deploy.

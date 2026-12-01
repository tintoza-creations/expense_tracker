import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Sparkles, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function LoadingState({ message = 'Loading your financial data...' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-primary">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
      <p className="text-sm font-medium text-muted-foreground">{message}</p>
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  error,
  onRetry,
}: {
  title?: string;
  error: unknown;
  onRetry?: () => void;
}) {
  const message =
    error instanceof Error ? error.message : 'Something went wrong while contacting Supabase.';
  return (
    <Card className="border-rose-200 bg-rose-50/70">
      <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-semibold text-rose-900">{title}</p>
            <p className="text-xs text-rose-700 mt-0.5">{message}</p>
          </div>
        </div>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-fuchsia-200 bg-fuchsia-50/40 px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-secondary text-primary">
        {icon ?? <Sparkles className="h-5 w-5" />}
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function FeedbackBanner({
  type,
  message,
  onDismiss,
}: {
  type: 'success' | 'error';
  message: string;
  onDismiss?: () => void;
}) {
  const isSuccess = type === 'success';
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
        isSuccess
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
          : 'border-rose-200 bg-rose-50 text-rose-900'
      }`}
    >
      <div className="flex items-center gap-2">
        {isSuccess ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
        ) : (
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
        )}
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-medium opacity-70 hover:opacity-100 cursor-pointer"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function OfflineBanner() {
  return (
    <div className="flex items-center justify-center gap-2 bg-fuchsia-950 px-4 py-2 text-xs font-medium text-fuchsia-50">
      <WifiOff className="h-3.5 w-3.5 text-fuchsia-300" />
      <span>
        You are offline. Financial records stay protected in Supabase and will sync once connected.
      </span>
    </div>
  );
}

export function SetupRequiredScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-fuchsia-50 via-white to-pink-50 p-4">
      <Card className="w-full max-w-lg border-fuchsia-200 shadow-lg">
        <CardHeader>
          <div className="mb-2 inline-flex w-fit items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-foreground">
            Supabase Setup Needed
          </div>
          <CardTitle className="text-xl">Connect your Supabase project</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>
            Supabase URL and publishable/anon key environment variables are missing in this build
            (<code className="rounded bg-muted px-1.5 py-0.5 text-foreground">VITE_SUPABASE_URL</code> /{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">NEXT_PUBLIC_SUPABASE_URL</code>).
          </p>
          <ol className="list-decimal space-y-2 pl-5 text-xs leading-relaxed">
            <li>For local dev: copy <code className="rounded bg-muted px-1">.env.example</code> to <code className="rounded bg-muted px-1">.env.local</code>, add your URL and key, and restart the dev server.</li>
            <li>For Vercel: verify <code className="rounded bg-muted px-1">VITE_SUPABASE_URL</code> &amp; <code className="rounded bg-muted px-1">VITE_SUPABASE_PUBLISHABLE_KEY</code> (or <code className="rounded bg-muted px-1">NEXT_PUBLIC_SUPABASE_URL</code> &amp; <code className="rounded bg-muted px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>) are set for Production/Preview, then <strong>Redeploy</strong>.</li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

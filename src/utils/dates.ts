import { addMonths, format, parse, subMonths } from 'date-fns';

export function getCurrentMonthKey(): string {
  return format(new Date(), 'yyyy-MM');
}

export function getCurrentYear(): string {
  return String(new Date().getFullYear());
}

export function getYearMonthKeys(year: string): string[] {
  return Array.from({ length: 12 }, (_, idx) => `${year}-${String(idx + 1).padStart(2, '0')}`);
}

export function formatMonthLabel(monthKey: string): string {
  try {
    return format(parse(monthKey, 'yyyy-MM', new Date()), 'MMMM yyyy');
  } catch {
    return monthKey;
  }
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const date = parse(monthKey, 'yyyy-MM', new Date());
  const next = delta >= 0 ? addMonths(date, delta) : subMonths(date, Math.abs(delta));
  return format(next, 'yyyy-MM');
}

export function getRecentMonthKeys(anchorMonthKey: string, count = 6): string[] {
  const anchor = parse(anchorMonthKey, 'yyyy-MM', new Date());
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    keys.push(format(subMonths(anchor, i), 'yyyy-MM'));
  }
  return keys;
}

/**
 * Timestamps are stored in UTC in Postgres (TIMESTAMPTZ) and displayed
 * in the user's local timezone.
 */
export function formatLocalDateTime(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatLocalDate(dateString: string | null | undefined): string {
  if (!dateString) return '—';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function toLocalDateInputValue(isoString?: string): string {
  const date = isoString ? new Date(isoString) : new Date();
  return format(date, 'yyyy-MM-dd');
}

export function localDateInputToUtcIso(dateStr: string): string {
  // Preserve current time of day in local timezone or noon local to avoid date shifts
  const [y, m, d] = dateStr.split('-').map(Number);
  const now = new Date();
  const local = new Date(y, (m || 1) - 1, d || 1, now.getHours(), now.getMinutes(), now.getSeconds());
  return local.toISOString();
}

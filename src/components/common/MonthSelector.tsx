import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatMonthLabel, getCurrentMonthKey, shiftMonthKey } from '@/utils/dates';

interface MonthSelectorProps {
  monthKey: string;
  onChange: (nextMonthKey: string) => void;
}

export function MonthSelector({ monthKey, onChange }: MonthSelectorProps) {
  const currentMonth = getCurrentMonthKey();
  const isCurrent = monthKey === currentMonth;

  return (
    <div className="flex items-center gap-1.5 rounded-xl border border-border bg-white p-1 shadow-xs">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        onClick={() => onChange(shiftMonthKey(monthKey, -1))}
        aria-label="Previous month"
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>

      <div className="flex items-center gap-1.5 px-2 text-sm font-semibold text-foreground min-w-[132px] justify-center">
        <Calendar className="h-3.5 w-3.5 text-primary" />
        <span>{formatMonthLabel(monthKey)}</span>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        onClick={() => onChange(shiftMonthKey(monthKey, 1))}
        aria-label="Next month"
      >
        <ChevronRight className="h-4 w-4" />
      </Button>

      {!isCurrent && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-8 px-2.5 text-xs"
          onClick={() => onChange(currentMonth)}
        >
          Today
        </Button>
      )}
    </div>
  );
}

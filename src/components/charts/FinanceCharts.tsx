import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { CategoryBreakdownItem, MonthlyTrendPoint } from '@/lib/calculations';
import { formatINR, formatINRCompact } from '@/lib/currency';

export function CategoryBreakdownChart({ data }: { data: CategoryBreakdownItem[] }) {
  const actualData = data.filter((d) => d.amount > 0);

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Expense Category Breakdown</CardTitle>
        <CardDescription>Actual spending distribution across categories</CardDescription>
      </CardHeader>
      <CardContent>
        {actualData.length === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-fuchsia-200 bg-fuchsia-50/40 text-xs text-muted-foreground">
            Record payments in Monthly Plan or Transactions to view category breakdown.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 items-center">
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={actualData}
                    dataKey="amount"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={3}
                  >
                    {actualData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: number) => formatINR(value)}
                    contentStyle={{
                      borderRadius: '12px',
                      borderColor: '#f0d7f6',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {actualData.map((item) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between rounded-xl bg-fuchsia-50/60 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate font-medium text-foreground">{item.name}</span>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <p className="font-semibold text-foreground">{formatINR(item.amount)}</p>
                    <p className="text-[11px] text-muted-foreground">{item.percentage}%</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function IncomeVsExpenseChart({ data }: { data: MonthlyTrendPoint[] }) {
  const hasAnyData = data.some((d) => d.income > 0 || d.expenses > 0);

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Income vs Expense</CardTitle>
        <CardDescription>6-month received income compared with actual expenses</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasAnyData ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-fuchsia-200 bg-fuchsia-50/40 text-xs text-muted-foreground">
            No income or expense transactions recorded yet for this period.
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f5d0fe" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6b4e77' }} />
                <YAxis
                  tickFormatter={(v: number) => formatINRCompact(v)}
                  tick={{ fontSize: 11, fill: '#6b4e77' }}
                />
                <Tooltip
                  formatter={(value: number) => formatINR(value)}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#f0d7f6',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="income" name="Income" fill="#c026d3" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expenses" name="Actual Expenses" fill="#f43f5e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MonthlySavingsTrendChart({ data }: { data: MonthlyTrendPoint[] }) {
  const hasSavings = data.some((d) => d.savings > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Monthly Savings Trend</CardTitle>
        <CardDescription>Actual savings deposits contributed each month</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasSavings ? (
          <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-fuchsia-200 bg-fuchsia-50/40 text-xs text-muted-foreground">
            Log a contribution in Savings to track your monthly savings trend.
          </div>
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="magentaSavingsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#c026d3" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#c026d3" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f5d0fe" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6b4e77' }} />
                <YAxis
                  tickFormatter={(v: number) => formatINRCompact(v)}
                  tick={{ fontSize: 11, fill: '#6b4e77' }}
                />
                <Tooltip
                  formatter={(value: number) => formatINR(value)}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#f0d7f6',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="savings"
                  name="Savings"
                  stroke="#a21caf"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#magentaSavingsGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

import { ErrorState, ChartSkeleton } from '@/components/feedback/feedback';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@/components/ui/misc';
import { CopyButton } from '@/components/code/code';
import { cn } from '@/lib/cn';

// ------------------------------------------------------------------ StatCard
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
  loading,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  /** Colours the value, for things that should draw attention (e.g. failing endpoints > 0). */
  tone?: 'default' | 'success' | 'warning' | 'danger';
  loading?: boolean;
  className?: string;
}) {
  const toneCls = {
    default: '',
    success: 'text-success',
    warning: 'text-warning',
    danger: 'text-danger',
  }[tone];
  return (
    <Card className={cn('p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        {Icon && <Icon className="size-4 text-muted-foreground" aria-hidden />}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-24" />
      ) : (
        <p className={cn('mt-1.5 text-2xl font-semibold tabular-nums', toneCls)}>{value}</p>
      )}
      {hint && !loading && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

// ------------------------------------------------------------------ ChartCard
export function ChartCard({
  title,
  description,
  actions,
  loading,
  error,
  onRetry,
  children,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div className="space-y-1">
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {actions}
      </CardHeader>
      <CardContent>
        {error ? (
          <ErrorState error={error} onRetry={onRetry} className="py-10" />
        ) : loading ? (
          <ChartSkeleton />
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------ KeyValueList
export interface KeyValueItem {
  label: string;
  value: React.ReactNode;
  /** Monospace for IDs, URLs and secrets. */
  mono?: boolean;
  /** Adds a copy button for this raw string. */
  copy?: string;
}

export function KeyValueList({
  items,
  className,
  columns = 1,
}: {
  items: KeyValueItem[];
  className?: string;
  columns?: 1 | 2;
}) {
  return (
    <dl className={cn('grid gap-x-8 gap-y-3', columns === 2 && 'sm:grid-cols-2', className)}>
      {items.map((it) => (
        <div
          key={it.label}
          className="grid min-w-0 grid-cols-[8.5rem_1fr] items-start gap-3 text-sm"
        >
          <dt className="pt-0.5 text-muted-foreground">{it.label}</dt>
          <dd
            className={cn(
              'flex min-w-0 items-center gap-1 break-all',
              it.mono && 'font-mono text-[13px]',
            )}
          >
            <span className="min-w-0">{it.value}</span>
            {it.copy && (
              <CopyButton value={it.copy} label={`Copy ${it.label}`} className="size-6 shrink-0" />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Colours for Recharts series. They are CSS variables, so charts follow the theme. */
export const chartColors = {
  success: 'var(--chart-1)',
  failure: 'var(--chart-2)',
  p50: 'var(--chart-3)',
  p95: 'var(--chart-4)',
  grid: 'var(--chart-grid)',
  text: 'var(--muted-foreground)',
} as const;

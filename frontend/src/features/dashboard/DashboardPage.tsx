import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Gauge,
  Inbox,
  Radio,
  Send,
  Webhook,
} from '@/components/icons';
import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChartSkeleton,
  ErrorState,
  PageHeader,
  RelativeTime,
  StatCard,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components';
import { useApiKeys } from '@/features/api-keys/api';
import { useEndpoints } from '@/features/endpoints/api';
import { useEvents } from '@/features/events/api';
import { useCurrentProject } from '@/features/projects/api';
import { cn } from '@/lib/cn';
import { formatDuration, formatNumber, formatPercent } from '@/lib/format';
import { useStats, type Range } from './api';

// Recharts is heavy: load it only when the dashboard is opened.
const DashboardCharts = lazy(() => import('./DashboardCharts'));

const RANGE_LABEL: Record<Range, string> = { '24h': '24h', '7d': '7 days', '30d': '30 days' };

function GettingStarted({ base }: { base: string }) {
  const keys = useApiKeys();
  const endpoints = useEndpoints();
  const events = useEvents({}, undefined, 1);
  if (keys.isLoading || endpoints.isLoading || events.isLoading) return null;

  const steps = [
    {
      done: (endpoints.data?.length ?? 0) > 0,
      label: 'Add an endpoint',
      hint: 'Where should we deliver events?',
      to: `${base}/endpoints?new=1`,
      icon: Webhook,
    },
    {
      done: (keys.data ?? []).some((k) => !k.revokedAt),
      label: 'Create an API key',
      hint: 'Lets your backend send events.',
      to: `${base}/api-keys?new=1`,
      icon: Send,
    },
    {
      done: (events.data?.events.length ?? 0) > 0,
      label: 'Send your first event',
      hint: 'One curl command is enough.',
      to: `${base}/api-keys`,
      icon: Radio,
    },
  ];
  if (steps.every((s) => s.done)) return null;
  const next = steps.find((s) => !s.done);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Get started</CardTitle>
        <CardDescription>Three steps to your first delivered webhook.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-3 md:grid-cols-3">
          {steps.map((s, i) => (
            <li
              key={s.label}
              className={cn(
                'flex items-start gap-3 rounded-lg border p-4',
                s.done && 'bg-muted/40',
              )}
            >
              {s.done ? (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-label="Done" />
              ) : (
                <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <div className="min-w-0 space-y-1">
                <p
                  className={cn(
                    'text-sm font-medium',
                    s.done && 'text-muted-foreground line-through',
                  )}
                >
                  {i + 1}. {s.label}
                </p>
                <p className="text-[13px] text-muted-foreground">{s.hint}</p>
                {s === next && (
                  <Button asChild size="sm" variant="brand" className="mt-1">
                    <Link to={s.to}>
                      {s.label} <ArrowRight aria-hidden />
                    </Link>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function NeedsAttention({
  stats,
  base,
}: {
  stats: NonNullable<ReturnType<typeof useStats>['data']>;
  base: string;
}) {
  const { deadDeliveries, disabledEndpoints } = stats.needsAttention;
  const empty = !deadDeliveries.length && !disabledEndpoints.length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="size-4 text-warning" aria-hidden /> Needs attention
        </CardTitle>
        <CardDescription>Dead deliveries and endpoints we switched off.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {empty && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-success" aria-hidden /> Everything is delivering.
            Nothing needs your attention.
          </p>
        )}
        {disabledEndpoints.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-medium text-muted-foreground uppercase">
              Disabled endpoints
            </h3>
            <ul className="divide-y rounded-lg border">
              {disabledEndpoints.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <Link
                      to={`${base}/endpoints/${e.id}`}
                      className="block truncate font-mono text-[13px] font-medium hover:underline"
                    >
                      {e.url}
                    </Link>
                    <p className="text-[13px] text-muted-foreground">{e.reason}</p>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link to={`${base}/endpoints/${e.id}`}>Review</Link>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {deadDeliveries.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-medium text-muted-foreground uppercase">
                Dead deliveries
              </h3>
              <Button asChild size="sm" variant="ghost">
                <Link to={`${base}/deliveries?status=dead`}>View all</Link>
              </Button>
            </div>
            <ul className="divide-y rounded-lg border">
              {deadDeliveries.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <Link
                      to={`${base}/deliveries/${d.id}`}
                      className="font-mono text-[13px] font-medium hover:underline"
                    >
                      {d.eventType}
                    </Link>
                    <p className="truncate text-[13px] text-muted-foreground">
                      {d.lastError ?? 'Gave up after repeated failures'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[13px] text-muted-foreground">
                    <Badge tone="danger">{d.attemptCount} attempts</Badge>
                    <RelativeTime value={d.updatedAt} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  const project = useCurrentProject();
  const base = `/p/${project.id}`;
  const [range, setRange] = useState<Range>('24h');
  const q = useStats(range);
  const s = q.data;
  const rate = s?.successRate;
  const loading = q.isLoading;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="How your webhooks are doing."
        actions={
          <Tabs value={range} onValueChange={(v) => setRange(v as Range)}>
            <TabsList aria-label="Time range">
              {(Object.keys(RANGE_LABEL) as Range[]).map((r) => (
                <TabsTrigger key={r} value={r}>
                  {r}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        }
      />
      {q.isError && !s ? (
        <ErrorState
          error={q.error}
          onRetry={() => void q.refetch()}
          title="Could not load statistics"
        />
      ) : (
        <div className="space-y-6">
          <GettingStarted base={base} />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatCard
              label={`Events (${RANGE_LABEL[range]})`}
              value={formatNumber(s?.events)}
              icon={Inbox}
              loading={loading}
            />
            <StatCard
              label="Deliveries"
              value={formatNumber(s?.deliveries)}
              icon={Send}
              loading={loading}
            />
            <StatCard
              label="Success rate"
              value={formatPercent(rate)}
              icon={Gauge}
              loading={loading}
              tone={
                rate == null
                  ? 'default'
                  : rate >= 0.98
                    ? 'success'
                    : rate >= 0.9
                      ? 'warning'
                      : 'danger'
              }
              hint={rate == null ? 'Nothing settled yet' : undefined}
            />
            <StatCard
              label="Latency p50 / p95"
              value={
                <span className="text-lg whitespace-nowrap">
                  {formatDuration(s?.latencyP50)} <span className="text-muted-foreground">/</span>{' '}
                  {formatDuration(s?.latencyP95)}
                </span>
              }
              loading={loading}
            />
            <StatCard
              label="Failing endpoints"
              value={
                (s?.failingEndpoints ?? 0) > 0 ? (
                  <Link to={`${base}/endpoints`} className="hover:underline">
                    {s?.failingEndpoints}
                  </Link>
                ) : (
                  (s?.failingEndpoints ?? 0)
                )
              }
              tone={(s?.failingEndpoints ?? 0) > 0 ? 'danger' : 'success'}
              loading={loading}
            />
          </div>
          <Suspense
            fallback={
              <div className="grid gap-4 lg:grid-cols-2">
                <ChartSkeleton />
                <ChartSkeleton />
              </div>
            }
          >
            <DashboardCharts
              stats={s}
              range={range}
              loading={loading}
              onRetry={() => void q.refetch()}
            />
          </Suspense>
          {s && <NeedsAttention stats={s} base={base} />}
        </div>
      )}
    </>
  );
}

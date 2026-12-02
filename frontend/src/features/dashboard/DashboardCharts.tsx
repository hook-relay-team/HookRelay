import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { chartColors, ChartCard, EmptyState } from '@/components';
import { formatDuration } from '@/lib/format';
import type { ProjectStats } from '@/types';

const tooltipStyle = {
  background: 'var(--popover)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  color: 'var(--popover-foreground)',
  fontSize: 13,
  boxShadow: 'var(--shadow-pop)',
};

const hour = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const full = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

const axisProps = {
  stroke: chartColors.text,
  tickLine: false,
  axisLine: false,
  fontSize: 12,
} as const;

/** Lazy-loaded: keeps Recharts out of the main bundle. */
export default function DashboardCharts({
  stats,
  range,
  loading,
  error,
  onRetry,
}: {
  stats: ProjectStats | undefined;
  range: '24h' | '7d' | '30d';
  loading: boolean;
  error?: unknown;
  onRetry: () => void;
}) {
  const fmtTick = (iso: string) =>
    range === '24h' ? hour.format(new Date(iso)) : day.format(new Date(iso));
  const series = stats?.series ?? [];
  const ok = series.reduce((a, b) => a + b.succeeded, 0);
  const bad = series.reduce((a, b) => a + b.failed, 0);
  const hasLatency = series.some((s) => s.p50 != null);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard
        title="Deliveries over time"
        description="Attempts that succeeded and failed"
        loading={loading}
        error={error}
        onRetry={onRetry}
      >
        {ok + bad === 0 ? (
          <EmptyState
            title="No attempts in this range"
            description="Send an event to see delivery activity."
            className="h-60 py-0"
          />
        ) : (
          <div
            role="img"
            aria-label={`Chart of delivery attempts over the last ${range}: ${ok} succeeded and ${bad} failed in total.`}
          >
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={series} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.grid} vertical={false} />
                <XAxis dataKey="time" tickFormatter={fmtTick} minTickGap={32} {...axisProps} />
                <YAxis allowDecimals={false} width={44} {...axisProps} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={(l) => full.format(new Date(String(l)))}
                  cursor={{ stroke: chartColors.grid }}
                />
                <Area
                  dataKey="succeeded"
                  name="Succeeded"
                  stackId="a"
                  stroke={chartColors.success}
                  fill={chartColors.success}
                  fillOpacity={0.25}
                  isAnimationActive={false}
                />
                <Area
                  dataKey="failed"
                  name="Failed"
                  stackId="a"
                  stroke={chartColors.failure}
                  fill={chartColors.failure}
                  fillOpacity={0.4}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
            <Legend
              items={[
                ['Succeeded', chartColors.success],
                ['Failed', chartColors.failure],
              ]}
            />
          </div>
        )}
      </ChartCard>

      <ChartCard
        title="Latency"
        description="Response time of attempts, p50 and p95"
        loading={loading}
        error={error}
        onRetry={onRetry}
      >
        {!hasLatency ? (
          <EmptyState
            title="No latency data"
            description="Latency appears once endpoints have responded."
            className="h-60 py-0"
          />
        ) : (
          <div
            role="img"
            aria-label={`Chart of p50 and p95 latency over the last ${range}. Overall p50 ${formatDuration(stats?.latencyP50)}, p95 ${formatDuration(stats?.latencyP95)}.`}
          >
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={series} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.grid} vertical={false} />
                <XAxis dataKey="time" tickFormatter={fmtTick} minTickGap={32} {...axisProps} />
                <YAxis
                  width={52}
                  tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}s` : `${v}ms`)}
                  {...axisProps}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={(l) => full.format(new Date(String(l)))}
                  formatter={(v) => formatDuration(Number(v))}
                  cursor={{ stroke: chartColors.grid }}
                />
                <Line
                  dataKey="p50"
                  name="p50"
                  stroke={chartColors.p50}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
                <Line
                  dataKey="p95"
                  name="p95"
                  stroke={chartColors.p95}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
            <Legend
              items={[
                ['p50', chartColors.p50],
                ['p95', chartColors.p95],
              ]}
            />
          </div>
        )}
      </ChartCard>
    </div>
  );
}

/** Colour is never the only cue: a legend names every series. */
function Legend({ items }: { items: [string, string][] }) {
  return (
    <ul className="mt-2 flex flex-wrap justify-center gap-4 text-xs text-muted-foreground">
      {items.map(([name, color]) => (
        <li key={name} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden />
          {name}
        </li>
      ))}
    </ul>
  );
}

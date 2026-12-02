import {
  Ban,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Clock,
  Loader2,
  PauseCircle,
  RotateCw,
  XCircle,
} from '@/components/icons';
import { useState } from 'react';
import { CodeBlock, JsonViewer } from '@/components/code/code';
import { Badge, type BadgeTone } from '@/components/ui/misc';
import { Tooltip } from '@/components/ui/overlays';
import { cn } from '@/lib/cn';
import { formatDateTime, formatDuration, relativeTime } from '@/lib/format';
import type { DeliveryAttempt, DeliveryStatus } from '@/types';

type IconType = React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
interface Look {
  label: string;
  tone: BadgeTone;
  icon: IconType;
}

const DELIVERY: Record<DeliveryStatus, Look> = {
  pending: { label: 'Pending', tone: 'neutral', icon: CircleDashed },
  delivering: { label: 'Delivering', tone: 'brand', icon: Loader2 },
  succeeded: { label: 'Succeeded', tone: 'success', icon: CheckCircle2 },
  retrying: { label: 'Retrying', tone: 'warning', icon: RotateCw },
  failed: { label: 'Failed', tone: 'danger', icon: XCircle },
  dead: { label: 'Dead', tone: 'danger', icon: Ban },
};
const ENDPOINT = {
  enabled: { label: 'Enabled', tone: 'success', icon: CheckCircle2 },
  disabled: { label: 'Disabled', tone: 'neutral', icon: PauseCircle },
  'auto-disabled': { label: 'Auto-disabled', tone: 'danger', icon: Ban },
} as const satisfies Record<string, Look>;

export type EndpointState = keyof typeof ENDPOINT;

/** Maps delivery statuses and endpoint states to a colour, an icon and a label. Never colour alone. */
export function StatusBadge(
  props: { kind: 'delivery'; status: DeliveryStatus } | { kind: 'endpoint'; status: EndpointState },
) {
  const look: Look = props.kind === 'delivery' ? DELIVERY[props.status] : ENDPOINT[props.status];
  const Icon = look.icon;
  return (
    <Badge tone={look.tone}>
      <Icon aria-hidden className={props.status === 'delivering' ? 'animate-spin' : undefined} />
      {look.label}
    </Badge>
  );
}

export function endpointState(e: {
  enabled: boolean;
  disabledReason: string | null;
}): EndpointState {
  return e.enabled ? 'enabled' : e.disabledReason ? 'auto-disabled' : 'disabled';
}

// ------------------------------------------------------------------ HttpStatusBadge
export function HttpStatusBadge({
  status,
  error,
}: {
  status: number | null | undefined;
  /** Network-level failure (no HTTP response), e.g. "timeout". */
  error?: string | null;
}) {
  if (status == null) {
    return (
      <Badge tone="danger" className="font-mono">
        {error ?? 'no response'}
      </Badge>
    );
  }
  const tone: BadgeTone =
    status < 300 ? 'success' : status < 400 ? 'brand' : status < 500 ? 'warning' : 'danger';
  return (
    <Badge tone={tone} className="font-mono tabular-nums">
      {status}
    </Badge>
  );
}

// ------------------------------------------------------------------ HealthIndicator
export type Health = 'healthy' | 'degraded' | 'failing' | 'disabled' | 'unknown';

/** Derives a health level from the last-24h success rate (0..1) and the current failure streak. */
export function healthOf(opts: {
  successRate: number | null | undefined;
  consecutiveFailures?: number;
  enabled?: boolean;
}): Health {
  if (opts.enabled === false) return 'disabled';
  if ((opts.consecutiveFailures ?? 0) >= 5) return 'failing';
  if (opts.successRate == null) return 'unknown';
  if (opts.successRate >= 0.98) return 'healthy';
  return opts.successRate >= 0.8 ? 'degraded' : 'failing';
}

const HEALTH: Record<Health, { label: string; dot: string }> = {
  healthy: { label: 'Healthy', dot: 'bg-success' },
  degraded: { label: 'Degraded', dot: 'bg-warning' },
  failing: { label: 'Failing', dot: 'bg-danger' },
  disabled: { label: 'Disabled', dot: 'bg-muted-foreground' },
  unknown: { label: 'No data', dot: 'bg-input' },
};

export function HealthIndicator({
  health,
  detail,
  className,
}: {
  health: Health;
  detail?: string;
  className?: string;
}) {
  const h = HEALTH[health];
  return (
    <span className={cn('inline-flex items-center gap-2 text-sm', className)}>
      <span className={cn('size-2 rounded-full', h.dot)} aria-hidden />
      <span>{h.label}</span>
      {detail && <span className="text-muted-foreground tabular-nums">{detail}</span>}
    </span>
  );
}

// ------------------------------------------------------------------ AttemptTimeline
function Headers({ headers }: { headers: Record<string, string> }) {
  const entries = Object.entries(headers);
  if (!entries.length) return <p className="text-sm text-muted-foreground">No headers</p>;
  return (
    <dl className="grid grid-cols-[minmax(0,max-content)_1fr] gap-x-4 gap-y-1 font-mono text-xs">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="break-all">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function parseJson(body: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(body) };
  } catch {
    return { ok: false };
  }
}

function Payload({ body, label }: { body: string | null; label: string }) {
  if (!body) return <p className="text-sm text-muted-foreground">Empty body</p>;
  const parsed = parseJson(body);
  return parsed.ok ? (
    <JsonViewer data={parsed.value} maxHeight={240} label={label} />
  ) : (
    <CodeBlock code={body} language="text" />
  );
}

function Attempt({
  a,
  last,
  defaultOpen,
}: {
  a: DeliveryAttempt;
  last: boolean;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const regionId = `attempt-${a.id}`;
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!last && <span className="absolute top-6 bottom-0 left-[11px] w-px bg-border" aria-hidden />}
      <span
        className={cn(
          'relative z-10 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full',
          a.success ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger',
        )}
      >
        {a.success ? (
          <CheckCircle2 className="size-4" aria-hidden />
        ) : (
          <XCircle className="size-4" aria-hidden />
        )}
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md text-left"
        >
          <ChevronRight
            className={cn('size-4 text-muted-foreground', open && 'rotate-90')}
            aria-hidden
          />
          <span className="text-sm font-medium">Attempt {a.attempt}</span>
          <HttpStatusBadge status={a.responseStatus} error={a.error?.type} />
          <span className="text-sm text-muted-foreground tabular-nums">
            {formatDuration(a.durationMs)}
          </span>
          <Tooltip content={formatDateTime(a.createdAt)}>
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              <Clock className="size-3.5" aria-hidden />
              {relativeTime(a.createdAt)}
            </span>
          </Tooltip>
        </button>
        {a.error && <p className="pl-5 text-sm text-danger">{a.error.message}</p>}
        {open && (
          <div id={regionId} className="grid gap-4 pl-5 lg:grid-cols-2">
            <section className="min-w-0 space-y-3" aria-label={`Attempt ${a.attempt} request`}>
              <h3 className="text-xs font-medium text-muted-foreground uppercase">Request</h3>
              <Headers headers={a.requestHeaders} />
              <Payload body={a.requestBody} label={`Attempt ${a.attempt} request body`} />
            </section>
            <section className="min-w-0 space-y-3" aria-label={`Attempt ${a.attempt} response`}>
              <h3 className="text-xs font-medium text-muted-foreground uppercase">Response</h3>
              {a.responseStatus == null ? (
                <p className="text-sm text-muted-foreground">No response received.</p>
              ) : (
                <>
                  <Headers headers={a.responseHeaders} />
                  <Payload body={a.responseBody} label={`Attempt ${a.attempt} response body`} />
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </li>
  );
}

/** Vertical timeline of every delivery attempt; the latest attempt starts expanded. */
export function AttemptTimeline({ attempts }: { attempts: DeliveryAttempt[] }) {
  if (!attempts.length) {
    return (
      <p className="text-sm text-muted-foreground">
        No attempts yet. This delivery is waiting to be sent.
      </p>
    );
  }
  return (
    <ol aria-label="Delivery attempts">
      {attempts.map((a, i) => (
        <Attempt
          key={a.id}
          a={a}
          last={i === attempts.length - 1}
          defaultOpen={i === attempts.length - 1}
        />
      ))}
    </ol>
  );
}

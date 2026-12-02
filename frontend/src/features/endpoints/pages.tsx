import { Eye, Pause, Pencil, Play, Plus, Send, Trash2, Webhook } from '@/components/icons';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import {
  Badge,
  Banner,
  Button,
  Card,
  CardContent,
  CodeBlock,
  columnHelper,
  ConfirmDialog,
  DataTable,
  DropdownMenuItem,
  DropdownMenuSeparator,
  EmptyState,
  endpointState,
  ErrorState,
  HealthIndicator,
  healthOf,
  HttpStatusBadge,
  IdBadge,
  KeyValueList,
  PageHeader,
  PageSkeleton,
  RelativeTime,
  RowActions,
  Section,
  SearchInput,
  SecretField,
  StatCard,
  StatusBadge,
  TableSkeleton,
  useCursorPagination,
} from '@/components';
import { DeliveriesTable } from '@/features/deliveries/DeliveriesTable';
import { useDeliveries } from '@/features/deliveries/api';
import { verifyTabs } from '@/features/docs/snippets';
import { useProjectId } from '@/features/projects/api';
import { useDialogParam } from '@/lib/use-filter-params';
import { errorMessage } from '@/lib/api';
import { formatDuration, formatPercent } from '@/lib/format';
import type { Endpoint } from '@/types';
import {
  useDeleteEndpoint,
  useEndpoint,
  useEndpointStats,
  useEndpoints,
  useRotateSecret,
  useSecretLoader,
  useTestEndpoint,
  useToggleEndpoint,
} from './api';
import { EndpointFormDialog } from './EndpointFormDialog';

/** "example.com/hooks/billing": enough to tell endpoints on one host apart. */
const hostPath = (url: string) => {
  try {
    const u = new URL(url);
    return u.pathname === '/' ? u.host : u.host + u.pathname;
  } catch {
    return url;
  }
};

const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

function Subscriptions({ eventTypes }: { eventTypes: string[] }) {
  if (!eventTypes.length) return <Badge tone="outline">All events</Badge>;
  const shown = eventTypes.slice(0, 2);
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((t) => (
        <Badge key={t} tone="neutral" className="font-mono">
          {t}
        </Badge>
      ))}
      {eventTypes.length > shown.length && (
        <Badge tone="outline">+{eventTypes.length - shown.length}</Badge>
      )}
    </span>
  );
}

const col = columnHelper<Endpoint>();

export function EndpointsPage() {
  const projectId = useProjectId();
  const base = `/p/${projectId}`;
  const navigate = useNavigate();
  const endpoints = useEndpoints();
  const toggle = useToggleEndpoint();
  const del = useDeleteEndpoint();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useDialogParam();
  const [deleting, setDeleting] = useState<Endpoint | null>(null);
  const columns = col.columns([
    col.accessor('url', {
      header: 'Endpoint',
      enableHiding: false,
      cell: (c) => (
        <div className="min-w-0 max-w-sm">
          <Link
            to={`${base}/endpoints/${c.row.original.id}`}
            className="block max-w-[9.5rem] min-[400px]:max-w-[13rem] truncate font-mono text-[13px] font-medium underline-offset-4 hover:underline sm:max-w-sm"
            title={c.getValue()}
          >
            {c.getValue()}
          </Link>
          {c.row.original.description && (
            <p className="truncate text-[13px] text-muted-foreground">
              {c.row.original.description}
            </p>
          )}
          {/* On phones the Status column is hidden to save width, so show it here instead. */}
          <div className="mt-1.5 sm:hidden">
            <StatusBadge kind="endpoint" status={endpointState(c.row.original)} />
          </div>
        </div>
      ),
    }),
    col.accessor('eventTypes', {
      header: 'Events',
      enableSorting: false,
      meta: { className: 'hidden xl:table-cell' },
      cell: (c) => <Subscriptions eventTypes={c.getValue()} />,
    }),
    col.display({
      id: 'status',
      header: 'Status',
      meta: { className: 'hidden sm:table-cell' },
      cell: ({ row }) => {
        const e = row.original;
        return (
          <div className="space-y-1">
            <StatusBadge kind="endpoint" status={endpointState(e)} />
            {e.consecutiveFailures > 0 && (
              <p className="text-xs text-muted-foreground tabular-nums">
                {e.consecutiveFailures} consecutive{' '}
                {e.consecutiveFailures === 1 ? 'failure' : 'failures'}
              </p>
            )}
          </div>
        );
      },
    }),
    col.accessor('createdAt', {
      header: 'Created',
      sortFn: 'datetime',
      meta: { className: 'hidden xl:table-cell' },
      cell: (c) => <RelativeTime value={c.getValue()} className="text-muted-foreground" />,
    }),
    col.display({
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      cell: ({ row }) => {
        const e = row.original;
        return (
          <RowActions label={`Actions for ${host(e.url)}`}>
            <DropdownMenuItem asChild>
              <Link to={`${base}/endpoints/${e.id}`}>
                <Eye aria-hidden /> View details
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                toggle.mutate(
                  { endpointId: e.id, enabled: !e.enabled },
                  {
                    onSuccess: () =>
                      toast.success(e.enabled ? 'Endpoint disabled' : 'Endpoint enabled'),
                    onError: (err) => toast.error(errorMessage(err)),
                  },
                )
              }
            >
              {e.enabled ? <Pause aria-hidden /> : <Play aria-hidden />}
              {e.enabled ? 'Disable' : 'Enable'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => setDeleting(e)}>
              <Trash2 aria-hidden /> Delete
            </DropdownMenuItem>
          </RowActions>
        );
      },
    }),
  ]);

  return (
    <>
      <PageHeader
        title="Endpoints"
        description="URLs that receive your events."
        actions={
          <Button variant="brand" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> Add endpoint
          </Button>
        }
      />
      <DataTable
        caption="Endpoints"
        columns={columns}
        data={endpoints.data}
        getRowId={(e) => e.id}
        isLoading={endpoints.isLoading}
        error={endpoints.error}
        onRetry={() => void endpoints.refetch()}
        search={search}
        columnToggle={false}
        toolbar={
          (endpoints.data?.length ?? 0) > 3 ? (
            <SearchInput
              value={search}
              onSearch={setSearch}
              placeholder="Filter endpoints…"
              label="Filter endpoints"
            />
          ) : undefined
        }
        empty={
          <EmptyState
            icon={Webhook}
            title="No endpoints yet"
            description="Add the URL where you want to receive events. We sign every request so you can verify it came from us."
            action={
              <Button variant="brand" onClick={() => setCreating(true)}>
                <Plus aria-hidden /> Add your first endpoint
              </Button>
            }
          />
        }
      />
      <EndpointFormDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(e) => {
          toast.success('Endpoint added');
          void navigate(`${base}/endpoints/${e.id}`);
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        destructive
        title="Delete this endpoint?"
        description={
          <>
            <span className="font-mono text-[13px]">{deleting?.url}</span> will stop receiving
            events. Deliveries still waiting for it are marked dead.
          </>
        }
        confirmText={deleting ? host(deleting.url) : undefined}
        confirmLabel="Delete endpoint"
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await del.mutateAsync(deleting.id);
            toast.success('Endpoint deleted');
          } catch (e) {
            toast.error(errorMessage(e));
            throw e;
          }
        }}
      />
    </>
  );
}

// ------------------------------------------------------------------ detail
function EndpointLog({ endpointId }: { endpointId: string }) {
  const projectId = useProjectId();
  const pager = useCursorPagination();
  const q = useDeliveries({ endpointId }, pager.cursor, 10);
  return (
    <DeliveriesTable
      caption="Deliveries to this endpoint"
      deliveries={q.data?.deliveries}
      isLoading={q.isLoading}
      error={q.error}
      onRetry={() => void q.refetch()}
      showEndpoint={false}
      pagination={pager.props(q.data?.nextCursor, q.isFetching)}
      empty={
        <EmptyState
          icon={Webhook}
          title="No deliveries yet"
          description="Send a test event, or send a real event that matches this endpoint's subscriptions."
          action={
            <Button asChild variant="outline" size="sm">
              <Link to={`/p/${projectId}/api-keys`}>Get an API key</Link>
            </Button>
          }
        />
      }
    />
  );
}

export function EndpointDetailPage() {
  const { endpointId = '' } = useParams();
  const projectId = useProjectId();
  const base = `/p/${projectId}`;
  const navigate = useNavigate();
  const q = useEndpoint(endpointId);
  const stats = useEndpointStats(endpointId);
  const toggle = useToggleEndpoint();
  const del = useDeleteEndpoint();
  const rotate = useRotateSecret(endpointId);
  const test = useTestEndpoint(endpointId);
  const loadSecret = useSecretLoader(endpointId);
  const [editing, setEditing] = useState(false);
  const [secretVersion, setSecretVersion] = useState(0);
  const [rotateOpen, setRotateOpen] = useState(false);

  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) {
    return (
      <ErrorState title="Endpoint not found" error={q.error} onRetry={() => void q.refetch()} />
    );
  }
  const e = q.data;
  const s = stats.data;
  const state = endpointState(e);
  const health = healthOf({
    successRate: s?.successRate,
    consecutiveFailures: e.consecutiveFailures,
    enabled: e.enabled,
  });
  const result = test.data;

  const setEnabled = (enabled: boolean) =>
    toggle.mutate(
      { endpointId: e.id, enabled },
      {
        onSuccess: () => {
          toast.success(enabled ? 'Endpoint enabled' : 'Endpoint disabled');
          void stats.refetch();
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    );

  return (
    <>
      <PageHeader
        back={{ to: `${base}/endpoints`, label: 'Endpoints' }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="truncate font-mono text-lg">{hostPath(e.url)}</span>
            <StatusBadge kind="endpoint" status={state} />
          </span>
        }
        description={e.description || e.url}
        actions={
          <>
            <Button
              variant="outline"
              loading={test.isPending}
              onClick={() => test.mutate({}, { onError: (err) => toast.error(errorMessage(err)) })}
            >
              <Send aria-hidden /> Send test event
            </Button>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil aria-hidden /> Edit
            </Button>
            {e.enabled && (
              <Button
                variant="outline"
                onClick={() => setEnabled(false)}
                loading={toggle.isPending}
              >
                <Pause aria-hidden /> Disable
              </Button>
            )}
            <ConfirmDialog
              trigger={
                <Button variant="outline" size="icon" aria-label="Delete endpoint">
                  <Trash2 aria-hidden />
                </Button>
              }
              destructive
              title="Delete this endpoint?"
              description="It will stop receiving events, and deliveries still waiting for it are marked dead."
              confirmText={host(e.url)}
              confirmLabel="Delete endpoint"
              onConfirm={async () => {
                try {
                  await del.mutateAsync(e.id);
                  toast.success('Endpoint deleted');
                  void navigate(`${base}/endpoints`, { replace: true });
                } catch (err) {
                  toast.error(errorMessage(err));
                  throw err;
                }
              }}
            />
          </>
        }
      />

      {!e.enabled && (
        <Banner
          tone={e.disabledReason ? 'danger' : 'warning'}
          title={
            e.disabledReason
              ? 'This endpoint was disabled automatically'
              : 'This endpoint is disabled'
          }
          className="mb-6"
          action={
            <Button
              size="sm"
              variant="outline"
              loading={toggle.isPending}
              onClick={() => setEnabled(true)}
            >
              <Play aria-hidden /> Re-enable
            </Button>
          }
        >
          {e.disabledReason ?? 'New events are not delivered to it.'}
          {e.disabledAt && (
            <>
              {' '}
              <RelativeTime value={e.disabledAt} />.
            </>
          )}{' '}
          Deliveries that were waiting are parked: re-enable the endpoint, then replay them from the
          deliveries log.
        </Banner>
      )}

      <div className="space-y-8">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            label="Success rate (24h)"
            value={formatPercent(s?.successRate)}
            loading={stats.isLoading}
            tone={
              s?.successRate == null
                ? 'default'
                : s.successRate >= 0.98
                  ? 'success'
                  : s.successRate >= 0.8
                    ? 'warning'
                    : 'danger'
            }
            hint={s ? `${s.attempts} ${s.attempts === 1 ? 'attempt' : 'attempts'}` : undefined}
          />
          <StatCard
            label="Avg latency"
            value={formatDuration(s?.avgLatencyMs)}
            loading={stats.isLoading}
          />
          <StatCard
            label="p95 latency"
            value={formatDuration(s?.p95LatencyMs)}
            loading={stats.isLoading}
          />
          <StatCard
            label="Health"
            loading={stats.isLoading}
            value={<HealthIndicator health={health} className="text-base font-semibold" />}
            hint={
              e.consecutiveFailures > 0
                ? `${e.consecutiveFailures} failures in a row`
                : 'Based on the last 24 hours'
            }
          />
        </div>

        {test.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            Sending a test event…
          </p>
        )}
        {result && (
          <Card aria-live="polite">
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-medium">Test event result</h2>
                <Button variant="ghost" size="sm" onClick={() => test.reset()}>
                  Dismiss
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone={result.success ? 'success' : 'danger'}>
                  {result.success ? 'Delivered' : 'Failed'}
                </Badge>
                <HttpStatusBadge status={result.status} error={result.error?.type} />
                <span className="text-sm text-muted-foreground tabular-nums">
                  {formatDuration(result.durationMs)}
                </span>
              </div>
              {result.error && <p className="text-sm text-danger">{result.error.message}</p>}
              {result.responseBody && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground uppercase">
                    Response body
                  </p>
                  <CodeBlock code={result.responseBody} language="text" />
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent>
            <KeyValueList
              columns={2}
              items={[
                { label: 'Endpoint ID', value: <IdBadge id={e.id} truncate={false} /> },
                { label: 'URL', value: e.url, mono: true, copy: e.url },
                { label: 'Subscribed to', value: <Subscriptions eventTypes={e.eventTypes} /> },
                { label: 'Timeout', value: `${Math.round(e.timeoutMs / 1000)} s` },
                { label: 'Rate limit', value: `${e.rateLimitPerSec} / second` },
                {
                  label: 'Custom headers',
                  value: e.headers.length ? e.headers.map((h) => h.key).join(', ') : 'None',
                  mono: e.headers.length > 0,
                },
                { label: 'Created', value: <RelativeTime value={e.createdAt} /> },
              ]}
            />
          </CardContent>
        </Card>

        <Section title="Recent attempts" description="The last requests we made to this endpoint.">
          {stats.isLoading ? (
            <Card>
              <TableSkeleton rows={3} columns={4} />
            </Card>
          ) : !s?.recentAttempts.length ? (
            <Card>
              <EmptyState
                title="No attempts yet"
                description="Attempts appear here as soon as we send something."
              />
            </Card>
          ) : (
            <Card>
              <ul className="divide-y">
                {s.recentAttempts.map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm"
                  >
                    <HttpStatusBadge status={a.responseStatus} error={a.errorType} />
                    <span className="text-muted-foreground">Attempt {a.attempt}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {formatDuration(a.durationMs)}
                    </span>
                    <RelativeTime value={a.createdAt} className="text-muted-foreground" />
                    <Link
                      to={`${base}/deliveries/${a.deliveryId}`}
                      className="ml-auto text-[13px] underline-offset-4 hover:underline"
                    >
                      View delivery<span className="sr-only"> (attempt {a.attempt})</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </Section>

        <Section
          title="Signing secret"
          description="Every request is signed with this secret. Keep it private; use it to verify requests on your side."
        >
          <SecretField
            key={secretVersion}
            label="signing secret"
            onReveal={loadSecret}
            onRotate={() => setRotateOpen(true)}
            rotating={rotate.isPending}
          />
          <div className="flex flex-wrap items-center gap-3">
            <ConfirmDialog
              open={rotateOpen}
              onOpenChange={setRotateOpen}
              title="Rotate the signing secret?"
              description={
                <>
                  A new secret is generated now. The current one keeps working for{' '}
                  <strong>24 hours</strong>, and both signatures are sent in{' '}
                  <code className="font-mono text-xs">webhook-signature</code> meanwhile, so you can
                  switch over without dropping events.
                </>
              }
              confirmLabel="Rotate secret"
              onConfirm={async () => {
                try {
                  await rotate.mutateAsync();
                  setSecretVersion((v) => v + 1);
                  toast.success('Secret rotated. The old one stays valid for 24 hours.');
                } catch (err) {
                  toast.error(errorMessage(err));
                  throw err;
                }
              }}
            />
            {e.hasPreviousSecret && (
              <p className="text-sm text-muted-foreground">
                Previous secret still accepted until{' '}
                <RelativeTime value={e.previousSecretExpiresAt} />.
              </p>
            )}
          </div>
        </Section>

        <Section
          id="verify-signatures"
          title="Verify signatures"
          description="Reject anything that is not signed by us, or that is older than 5 minutes."
        >
          <CodeBlock tabs={verifyTabs} />
          <p className="text-sm text-muted-foreground">
            More detail, including replay protection, in the{' '}
            <a
              className="underline underline-offset-4"
              href="/docs#verifying-signatures"
              target="_blank"
              rel="noreferrer"
            >
              verification guide
            </a>
            .
          </p>
        </Section>

        <Section
          title="Delivery log"
          actions={
            <Button asChild variant="ghost" size="sm">
              <Link to={`${base}/deliveries?endpointId=${e.id}`}>View all</Link>
            </Button>
          }
        >
          <EndpointLog endpointId={e.id} />
        </Section>
      </div>
      <EndpointFormDialog
        open={editing}
        onOpenChange={setEditing}
        endpoint={e}
        onSaved={() => toast.success('Endpoint updated')}
      />
    </>
  );
}

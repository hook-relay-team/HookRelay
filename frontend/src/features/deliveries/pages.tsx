import { Inbox, RotateCw } from '@/components/icons';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import {
  AttemptTimeline,
  Banner,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  DateRangePicker,
  EmptyState,
  ErrorState,
  FilterBar,
  IdBadge,
  KeyValueList,
  PageHeader,
  PageSkeleton,
  RelativeTime,
  SearchInput,
  Section,
  SelectFilter,
  StatusBadge,
  useCursorPagination,
} from '@/components';
import { useEndpoints } from '@/features/endpoints/api';
import { useEventTypes } from '@/features/event-types/api';
import { useProjectId } from '@/features/projects/api';
import { errorMessage } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { useFilterParams } from '@/lib/use-filter-params';
import type { DeliveryStatus } from '@/types';
import {
  useBulkReplay,
  useDelivery,
  useDeliveries,
  useRetryDelivery,
  type DeliveryFilters,
} from './api';
import { DeliveriesTable } from './DeliveriesTable';

const STATUSES: DeliveryStatus[] = [
  'pending',
  'delivering',
  'retrying',
  'succeeded',
  'failed',
  'dead',
];
const FILTER_KEYS = ['status', 'endpointId', 'eventType', 'eventId', 'from', 'to'] as const;
const OBJECT_ID = /^[0-9a-f]{24}$/i;

/** The list itself is keyed by the filters, so changing a filter starts again at page 1. */
function DeliveriesList({
  filters,
  toolbar,
}: {
  filters: DeliveryFilters;
  toolbar: React.ReactNode;
}) {
  const projectId = useProjectId();
  const pager = useCursorPagination();
  const q = useDeliveries(filters, pager.cursor);
  return (
    <DeliveriesTable
      caption="Deliveries"
      deliveries={q.data?.deliveries}
      isLoading={q.isLoading}
      error={q.error}
      onRetry={() => void q.refetch()}
      toolbar={toolbar}
      pagination={pager.props(q.data?.nextCursor, q.isFetching)}
      empty={
        <EmptyState
          icon={Inbox}
          title={
            Object.values(filters).some(Boolean)
              ? 'No deliveries match these filters'
              : 'No deliveries yet'
          }
          description={
            Object.values(filters).some(Boolean)
              ? 'Try widening the date range or clearing a filter.'
              : 'Deliveries appear here as soon as you send an event to an endpoint.'
          }
          action={
            !Object.values(filters).some(Boolean) ? (
              <Button asChild variant="brand">
                <Link to={`/p/${projectId}/endpoints`}>Set up an endpoint</Link>
              </Button>
            ) : undefined
          }
        />
      }
    />
  );
}

export function DeliveriesPage() {
  const f = useFilterParams(FILTER_KEYS);
  const endpoints = useEndpoints();
  const eventTypes = useEventTypes();
  const replay = useBulkReplay();
  const { values: v } = f;

  const filters: DeliveryFilters = {
    status: STATUSES.includes(v.status as DeliveryStatus)
      ? (v.status as DeliveryStatus)
      : undefined,
    endpointId: v.endpointId,
    eventType: v.eventType,
    eventId: v.eventId && OBJECT_ID.test(v.eventId) ? v.eventId : undefined,
    from: v.from,
    to: v.to,
  };
  const canReplay = !filters.status || filters.status === 'failed' || filters.status === 'dead';
  const invalidEventId = !!v.eventId && !OBJECT_ID.test(v.eventId);

  const toolbar = (
    <div className="flex w-full flex-col gap-2">
      <FilterBar activeCount={f.active} onClear={f.clear}>
        <SearchInput
          value={v.eventId ?? ''}
          onSearch={(s) => f.set({ eventId: s.trim() || undefined })}
          placeholder="Search by event ID…"
          label="Search by event ID"
        />
        <SelectFilter
          label="Status"
          value={v.status}
          onChange={(s) => f.set({ status: s })}
          options={STATUSES.map((s) => ({ value: s, label: s[0]?.toUpperCase() + s.slice(1) }))}
        />
        <SelectFilter
          label="Endpoint"
          value={v.endpointId}
          onChange={(s) => f.set({ endpointId: s })}
          options={(endpoints.data ?? []).map((e) => ({ value: e.id, label: e.url }))}
        />
        <SelectFilter
          label="Event type"
          value={v.eventType}
          onChange={(s) => f.set({ eventType: s })}
          options={(eventTypes.data ?? []).map((t) => ({ value: t.name, label: t.name }))}
        />
        <DateRangePicker
          value={{ from: v.from, to: v.to }}
          onChange={(r) => f.set({ from: r.from, to: r.to })}
        />
      </FilterBar>
      {invalidEventId && (
        <p role="alert" className="text-[13px] text-danger">
          Enter a full 24-character event ID to search.
        </p>
      )}
    </div>
  );

  const summary = [
    filters.status && `status “${filters.status}”`,
    filters.endpointId && 'the selected endpoint',
    filters.eventType && `event type “${filters.eventType}”`,
    (filters.from || filters.to) && 'the selected dates',
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        title="Deliveries"
        description="Every attempt to deliver an event to an endpoint."
        actions={
          canReplay && (
            <ConfirmDialog
              trigger={
                <Button variant="outline">
                  <RotateCw aria-hidden /> Replay failed
                </Button>
              }
              title="Replay failed deliveries?"
              description={
                <>
                  Every <strong>failed</strong> or <strong>dead</strong> delivery matching{' '}
                  {summary.length ? summary.join(', ') : 'the current view (no filters)'} will be
                  queued again with a fresh retry budget. Up to 500 at a time; deliveries to
                  disabled endpoints are skipped.
                </>
              }
              confirmLabel="Replay"
              onConfirm={async () => {
                try {
                  const r = await replay.mutateAsync({
                    status: filters.status as 'failed' | 'dead' | undefined,
                    endpointId: filters.endpointId,
                    eventType: filters.eventType,
                    from: filters.from,
                    to: filters.to,
                  });
                  toast.success(
                    r.replayed
                      ? `Replaying ${r.replayed} ${r.replayed === 1 ? 'delivery' : 'deliveries'}` +
                          (r.skippedDisabledEndpoint
                            ? ` (${r.skippedDisabledEndpoint} skipped: endpoint disabled)`
                            : '')
                      : r.skippedDisabledEndpoint
                        ? `${r.skippedDisabledEndpoint} skipped: their endpoint is disabled`
                        : 'Nothing to replay',
                  );
                } catch (e) {
                  toast.error(errorMessage(e));
                  throw e;
                }
              }}
            />
          )
        }
      />
      <DeliveriesList key={f.key} filters={filters} toolbar={toolbar} />
    </>
  );
}

export function DeliveryDetailPage() {
  const { deliveryId = '' } = useParams();
  const projectId = useProjectId();
  const base = `/p/${projectId}`;
  const q = useDelivery(deliveryId);
  const retry = useRetryDelivery();

  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) {
    return (
      <ErrorState title="Delivery not found" error={q.error} onRetry={() => void q.refetch()} />
    );
  }
  const d = q.data;
  const canRetry = d.status === 'failed' || d.status === 'dead';

  return (
    <>
      <PageHeader
        back={{ to: `${base}/deliveries`, label: 'Deliveries' }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-lg">{d.eventType}</span>
            <StatusBadge kind="delivery" status={d.status} />
          </span>
        }
        description={d.endpointUrl ?? undefined}
        actions={
          canRetry && (
            <Button
              variant="brand"
              loading={retry.isPending}
              onClick={() =>
                retry.mutate(d.id, {
                  onSuccess: () => toast.success('Retry queued'),
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <RotateCw aria-hidden /> Retry now
            </Button>
          )
        }
      />
      {d.status === 'failed' && d.lastError === 'Endpoint is disabled' && (
        <Banner
          tone="warning"
          title="This delivery was parked because the endpoint is disabled"
          className="mb-6"
        >
          Re-enable{' '}
          <Link className="underline" to={`${base}/endpoints/${d.endpointId}`}>
            the endpoint
          </Link>
          , then retry.
        </Banner>
      )}
      <div className="space-y-8">
        <Card>
          <CardContent>
            <KeyValueList
              columns={2}
              items={[
                { label: 'Delivery ID', value: <IdBadge id={d.id} truncate={false} /> },
                {
                  label: 'Event',
                  value: (
                    <Link
                      className="font-mono text-[13px] underline-offset-4 hover:underline"
                      to={`${base}/events/${d.eventId}`}
                    >
                      {d.eventId}
                    </Link>
                  ),
                },
                {
                  label: 'Endpoint',
                  value: (
                    <Link
                      className="break-all underline-offset-4 hover:underline"
                      to={`${base}/endpoints/${d.endpointId}`}
                    >
                      {d.endpointUrl ?? d.endpointId}
                    </Link>
                  ),
                },
                { label: 'Attempts', value: d.attemptCount },
                { label: 'Last duration', value: formatDuration(d.lastDurationMs) },
                { label: 'Created', value: <RelativeTime value={d.createdAt} /> },
                ...(d.nextAttemptAt && d.status === 'retrying'
                  ? [{ label: 'Next attempt', value: <RelativeTime value={d.nextAttemptAt} /> }]
                  : []),
                ...(d.completedAt
                  ? [{ label: 'Finished', value: <RelativeTime value={d.completedAt} /> }]
                  : []),
              ]}
            />
          </CardContent>
        </Card>
        <Section
          title="Attempts"
          description="Every request we made, with what was sent and what came back."
        >
          <Card>
            <CardContent>
              <AttemptTimeline attempts={d.attempts} />
            </CardContent>
          </Card>
        </Section>
      </div>
    </>
  );
}

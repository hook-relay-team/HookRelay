import { Inbox, Send } from '@/components/icons';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  CardContent,
  columnHelper,
  DataTable,
  DateRangePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  ErrorState,
  FilterBar,
  IdBadge,
  JsonViewer,
  KeyValueList,
  PageHeader,
  PageSkeleton,
  RelativeTime,
  SearchInput,
  Section,
  Select,
  SelectContent,
  SelectFilter,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useCursorPagination,
  type BadgeTone,
} from '@/components';
import { DeliveriesTable } from '@/features/deliveries/DeliveriesTable';
import { useEndpoints } from '@/features/endpoints/api';
import { useEventTypes } from '@/features/event-types/api';
import { useProjectId } from '@/features/projects/api';
import { errorMessage } from '@/lib/api';
import { useFilterParams } from '@/lib/use-filter-params';
import type { EventSummary } from '@/types';
import { useEvent, useEvents, useResendEvent, type EventFilters } from './api';

const FILTER_KEYS = ['q', 'eventType', 'from', 'to'] as const;
const col = columnHelper<EventSummary>();

const statusTone: Record<string, BadgeTone> = {
  succeeded: 'success',
  retrying: 'warning',
  pending: 'neutral',
  delivering: 'brand',
  failed: 'danger',
  dead: 'danger',
};

function EventsList({ filters, toolbar }: { filters: EventFilters; toolbar: React.ReactNode }) {
  const projectId = useProjectId();
  const pager = useCursorPagination();
  const q = useEvents(filters, pager.cursor);

  const columns = col.columns([
    col.accessor('id', {
      header: 'Event ID',
      enableHiding: false,
      cell: (c) => (
        <Link
          to={`/p/${projectId}/events/${c.getValue()}`}
          className="font-mono text-[13px] underline-offset-4 hover:underline"
        >
          {c.getValue()}
        </Link>
      ),
    }),
    col.accessor('eventType', {
      header: 'Type',
      meta: { className: 'hidden md:table-cell' },
      cell: (c) => <span className="font-mono text-[13px]">{c.getValue()}</span>,
    }),
    col.display({
      id: 'deliveries',
      header: 'Deliveries',
      cell: ({ row }) => {
        const { total, byStatus } = row.original.deliveries;
        if (!total) return <span className="text-muted-foreground">No endpoints matched</span>;
        return (
          <span className="flex flex-wrap gap-1">
            {Object.entries(byStatus).map(([s, n]) => (
              <Badge key={s} tone={statusTone[s] ?? 'neutral'}>
                {n} {s}
              </Badge>
            ))}
          </span>
        );
      },
    }),
    col.accessor('createdAt', {
      header: 'Received',
      sortFn: 'datetime',
      meta: { className: 'hidden xl:table-cell' },
      cell: (c) => <RelativeTime value={c.getValue()} className="text-muted-foreground" />,
    }),
  ]);

  const filtered = Object.values(filters).some(Boolean);
  return (
    <DataTable
      caption="Events"
      columns={columns}
      data={q.data?.events}
      getRowId={(e) => e.id}
      isLoading={q.isLoading}
      error={q.error}
      onRetry={() => void q.refetch()}
      toolbar={toolbar}
      columnToggle={false}
      pagination={pager.props(q.data?.nextCursor, q.isFetching)}
      empty={
        <EmptyState
          icon={Inbox}
          title={filtered ? 'No events match these filters' : 'No events yet'}
          description={
            filtered
              ? 'Try a different event type or date range.'
              : 'Send an event with your API key and it will show up here.'
          }
          action={
            !filtered ? (
              <Button asChild variant="brand">
                <Link to={`/p/${projectId}/api-keys`}>Get an API key</Link>
              </Button>
            ) : undefined
          }
        />
      }
    />
  );
}

export function EventsPage() {
  const f = useFilterParams(FILTER_KEYS);
  const eventTypes = useEventTypes();
  const { values: v } = f;
  const filters: EventFilters = { q: v.q, eventType: v.eventType, from: v.from, to: v.to };

  return (
    <>
      <PageHeader
        title="Events"
        description="Everything you have sent to HookRelay, newest first."
      />
      <EventsList
        key={f.key}
        filters={filters}
        toolbar={
          <FilterBar activeCount={f.active} onClear={f.clear}>
            <SearchInput
              value={v.q ?? ''}
              onSearch={(s) => f.set({ q: s.trim() || undefined })}
              placeholder="Event ID or idempotency key…"
              label="Search events by ID or idempotency key"
              className="max-w-sm"
            />
            <SelectFilter
              label="Type"
              value={v.eventType}
              onChange={(s) => f.set({ eventType: s })}
              options={(eventTypes.data ?? []).map((t) => ({ value: t.name, label: t.name }))}
            />
            <DateRangePicker
              value={{ from: v.from, to: v.to }}
              onChange={(r) => f.set({ from: r.from, to: r.to })}
            />
          </FilterBar>
        }
      />
    </>
  );
}

function ResendDialog({
  eventId,
  open,
  onOpenChange,
}: {
  eventId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const projectId = useProjectId();
  const navigate = useNavigate();
  const endpoints = useEndpoints();
  const resend = useResendEvent(eventId);
  const [endpointId, setEndpointId] = useState('');
  const enabled = (endpoints.data ?? []).filter((e) => e.enabled);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Resend event</DialogTitle>
          <DialogDescription>
            Sends this event to one endpoint again as a new delivery, regardless of its
            subscriptions.
          </DialogDescription>
        </DialogHeader>
        {enabled.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No enabled endpoints. Enable or add one first.
          </p>
        ) : (
          <div className="grid gap-1.5">
            <label htmlFor="resend-endpoint" className="text-sm font-medium">
              Endpoint
            </label>
            <Select value={endpointId} onValueChange={setEndpointId}>
              <SelectTrigger id="resend-endpoint">
                <SelectValue placeholder="Choose an endpoint" />
              </SelectTrigger>
              <SelectContent>
                {enabled.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    <span className="font-mono text-[13px]">{e.url}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="brand"
            disabled={!endpointId}
            loading={resend.isPending}
            onClick={() =>
              resend.mutate(endpointId, {
                onSuccess: (d) => {
                  toast.success('Resend queued');
                  onOpenChange(false);
                  void navigate(`/p/${projectId}/deliveries/${d.id}`);
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            <Send aria-hidden /> Resend
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EventDetailPage() {
  const { eventId = '' } = useParams();
  const projectId = useProjectId();
  const q = useEvent(eventId);
  const [resending, setResending] = useState(false);

  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data)
    return <ErrorState title="Event not found" error={q.error} onRetry={() => void q.refetch()} />;
  const e = q.data;

  return (
    <>
      <PageHeader
        back={{ to: `/p/${projectId}/events`, label: 'Events' }}
        title={<span className="font-mono text-lg">{e.eventType}</span>}
        description="Payload as received, and where it was delivered."
        actions={
          <Button variant="outline" onClick={() => setResending(true)}>
            <Send aria-hidden /> Resend to endpoint…
          </Button>
        }
      />
      <div className="space-y-8">
        <Card>
          <CardContent>
            <KeyValueList
              columns={2}
              items={[
                { label: 'Event ID', value: <IdBadge id={e.id} truncate={false} /> },
                { label: 'Received', value: <RelativeTime value={e.createdAt} /> },
                { label: 'Type', value: e.eventType, mono: true },
                ...(e.idempotencyKey
                  ? [
                      {
                        label: 'Idempotency key',
                        value: e.idempotencyKey,
                        mono: true,
                        copy: e.idempotencyKey,
                      },
                    ]
                  : []),
              ]}
            />
          </CardContent>
        </Card>
        <Section title="Payload">
          <JsonViewer
            data={e.payload}
            defaultExpandDepth={3}
            maxHeight={420}
            label="Event payload"
          />
        </Section>
        <Section title="Deliveries" description="One per matching endpoint.">
          <DeliveriesTable
            caption="Deliveries of this event"
            deliveries={e.deliveries}
            empty={
              <EmptyState
                icon={Inbox}
                title="No endpoint matched this event"
                description="No enabled endpoint subscribes to this event type. You can still resend it to one."
              />
            }
          />
        </Section>
      </div>
      <ResendDialog eventId={e.id} open={resending} onOpenChange={setResending} />
    </>
  );
}

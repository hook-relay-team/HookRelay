import { Eye, RotateCw } from '@/components/icons';
import { Link } from 'react-router';
import { toast } from 'sonner';
import {
  columnHelper,
  DataTable,
  DropdownMenuItem,
  HttpStatusBadge,
  RelativeTime,
  RowActions,
  StatusBadge,
  type CursorPagination,
} from '@/components';
import { useProjectId } from '@/features/projects/api';
import { errorMessage } from '@/lib/api';
import type { Delivery } from '@/types';
import { useRetryDelivery } from './api';

const col = columnHelper<Delivery>();

/** Deliveries as a table. Shared by the deliveries log, endpoint pages and event pages. */
export function DeliveriesTable({
  caption,
  deliveries,
  isLoading,
  error,
  onRetry,
  pagination,
  toolbar,
  empty,
  showEndpoint = true,
}: {
  caption: string;
  deliveries: Delivery[] | undefined;
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  pagination?: CursorPagination;
  toolbar?: React.ReactNode;
  empty?: React.ReactNode;
  showEndpoint?: boolean;
}) {
  const projectId = useProjectId();
  const base = `/p/${projectId}`;
  const retry = useRetryDelivery();

  const columns = col.columns([
    col.accessor('status', {
      header: 'Status',
      cell: (c) => <StatusBadge kind="delivery" status={c.getValue()} />,
    }),
    col.accessor('eventType', {
      header: 'Event type',
      cell: (c) => (
        <Link
          to={`${base}/deliveries/${c.row.original.id}`}
          className="block max-w-[6.5rem] min-[400px]:max-w-[9.5rem] truncate font-mono text-[13px] hover:underline sm:max-w-none"
        >
          {c.getValue()}
        </Link>
      ),
    }),
    col.accessor('endpointUrl', {
      header: 'Endpoint',
      enableHiding: showEndpoint,
      meta: { className: 'hidden xl:table-cell' },
      cell: (c) => (
        <Link
          to={`${base}/endpoints/${c.row.original.endpointId}`}
          className="block max-w-[12rem] 2xl:max-w-64 truncate font-mono text-[13px] text-muted-foreground hover:text-foreground"
          title={c.getValue() ?? undefined}
        >
          {c.getValue() ?? c.row.original.endpointId}
        </Link>
      ),
    }),
    col.accessor('attemptCount', {
      header: 'Attempts',
      meta: { className: 'hidden xl:table-cell' },
      cell: (c) => <span className="tabular-nums">{c.getValue()}</span>,
    }),
    col.accessor('lastResponseStatus', {
      header: 'Last response',
      meta: { className: 'hidden sm:table-cell' },
      cell: (c) =>
        c.row.original.attemptCount === 0 ? (
          <span className="text-muted-foreground">–</span>
        ) : (
          <HttpStatusBadge status={c.getValue()} error={c.row.original.lastError} />
        ),
    }),
    col.accessor('createdAt', {
      header: 'Created',
      sortFn: 'datetime',
      meta: { className: 'hidden sm:table-cell' },
      cell: (c) => <RelativeTime value={c.getValue()} className="text-muted-foreground" />,
    }),
    col.display({
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      cell: ({ row }) => {
        const d = row.original;
        return (
          <RowActions label={`Actions for delivery of ${d.eventType}`}>
            <DropdownMenuItem asChild>
              <Link to={`${base}/deliveries/${d.id}`}>
                <Eye aria-hidden /> View details
              </Link>
            </DropdownMenuItem>
            {(d.status === 'failed' || d.status === 'dead') && (
              <DropdownMenuItem
                onSelect={() =>
                  retry.mutate(d.id, {
                    onSuccess: () => toast.success('Retry queued'),
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                }
              >
                <RotateCw aria-hidden /> Retry now
              </DropdownMenuItem>
            )}
          </RowActions>
        );
      },
    }),
  ]);

  return (
    <DataTable
      caption={caption}
      columns={columns}
      data={deliveries}
      getRowId={(d) => d.id}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      pagination={pagination}
      toolbar={toolbar}
      empty={empty}
      columnToggle={false}
      initialColumnVisibility={showEndpoint ? undefined : { endpointUrl: false }}
    />
  );
}

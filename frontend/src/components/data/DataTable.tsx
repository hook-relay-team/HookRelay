import {
  columnFilteringFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
} from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  MoreHorizontal,
} from '@/components/icons';
import { useState } from 'react';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/feedback/feedback';
import { Button } from '@/components/ui/button';
import { Card, Table, TBody, TD, TH, THead, TR } from '@/components/ui/misc';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/overlays';
import { cn } from '@/lib/cn';

// Module scope on purpose: TanStack Table needs stable feature/column references.
export const tableFeaturesConfig = tableFeatures({
  rowSortingFeature,
  columnVisibilityFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text, datetime: sortFn_datetime },
  filterFns: { includesString: filterFn_includesString },
});

/**
 * Put `meta: { className: 'hidden md:table-cell' }` on a column to hide it on small screens
 * (applies to its header and cells), so the important columns fit without sideways scrolling.
 */
export const colClass = (def: { meta?: unknown } | undefined) =>
  (def?.meta as { className?: string } | undefined)?.className;

export type DataTableColumn<T extends RowData> = ColumnDef<typeof tableFeaturesConfig, T>;
/** `const col = columnHelper<Row>(); col.accessor('name', { header: 'Name' })`, etc. */
export const columnHelper = <T extends RowData>() =>
  createColumnHelper<typeof tableFeaturesConfig, T>();

export interface CursorPagination {
  hasNext: boolean;
  hasPrev: boolean;
  onNext: () => void;
  onPrev: () => void;
  /** 1-based page number, shown between the buttons. */
  page?: number;
  isFetching?: boolean;
}

export interface DataTableProps<T extends RowData> {
  /** Accessible name for the table. */
  caption: string;
  columns: DataTableColumn<T>[];
  data: T[] | undefined;
  getRowId?: (row: T, index: number) => string;
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  /** Client-side text filter across the loaded rows (server-side filters belong in FilterBar). */
  search?: string;
  empty?: React.ReactNode;
  /** Left side of the toolbar, usually a FilterBar. */
  toolbar?: React.ReactNode;
  columnToggle?: boolean;
  pagination?: CursorPagination;
  /** Mouse convenience only: keyboard users reach the same target through a link in a cell. */
  onRowClick?: (row: T) => void;
  initialColumnVisibility?: Record<string, boolean>;
  className?: string;
}

/** A kebab menu for per-row actions. Give it DropdownMenuItems as children. */
export function RowActions({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent onClick={(e) => e.stopPropagation()}>{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DataTable<T extends RowData>({
  caption,
  columns,
  data,
  getRowId,
  isLoading,
  error,
  onRetry,
  search,
  empty,
  toolbar,
  columnToggle = true,
  pagination,
  onRowClick,
  initialColumnVisibility,
  className,
}: DataTableProps<T>) {
  const [columnVisibility, setColumnVisibility] = useState(initialColumnVisibility ?? {});
  const rows = data ?? STABLE_EMPTY;
  const table = useTable({
    features: tableFeaturesConfig,
    columns,
    data: rows as T[],
    getRowId,
    globalFilterFn: 'includesString',
    state: { columnVisibility, globalFilter: search ?? '' },
    onColumnVisibilityChange: setColumnVisibility,
  });

  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide() && c.id !== 'actions');
  const visibleRows = table.getRowModel().rows;
  const colCount = table.getVisibleLeafColumns().length;
  const showToolbar = toolbar || (columnToggle && hideable.length > 1);

  return (
    <div className={cn('space-y-3', className)}>
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-1 flex-wrap items-center gap-2">{toolbar}</div>
          {columnToggle && hideable.length > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <Columns3 aria-hidden /> Columns
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Show columns</DropdownMenuLabel>
                {hideable.map((c) => (
                  <DropdownMenuCheckboxItem
                    key={c.id}
                    checked={c.getIsVisible()}
                    onCheckedChange={(v) => c.toggleVisibility(!!v)}
                    onSelect={(e) => e.preventDefault()}
                  >
                    {typeof c.columnDef.header === 'string' ? c.columnDef.header : c.id}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}

      <Card className="overflow-hidden">
        {error ? (
          <ErrorState error={error} onRetry={onRetry} title="Could not load data" />
        ) : isLoading ? (
          <TableSkeleton columns={Math.max(colCount, 3)} />
        ) : visibleRows.length === 0 ? (
          (empty ?? (
            <EmptyState
              title={search ? 'No matches' : 'Nothing here yet'}
              description={search ? 'Try a different search.' : undefined}
            />
          ))
        ) : (
          <Table aria-label={caption}>
            <THead>
              {table.getHeaderGroups().map((group) => (
                <TR key={group.id}>
                  {group.headers.map((header) => {
                    const sorted = header.column.getIsSorted();
                    const canSort = header.column.getCanSort();
                    return (
                      <TH
                        key={header.id}
                        scope="col"
                        className={colClass(header.column.columnDef)}
                        aria-sort={
                          sorted === 'asc'
                            ? 'ascending'
                            : sorted === 'desc'
                              ? 'descending'
                              : undefined
                        }
                      >
                        {header.isPlaceholder ? null : canSort ? (
                          <button
                            type="button"
                            onClick={() => header.column.toggleSorting(sorted === 'asc')}
                            className="-mx-1 inline-flex items-center gap-1 rounded-sm px-1 py-0.5 hover:text-foreground"
                          >
                            <table.FlexRender header={header} />
                            {sorted === 'asc' ? (
                              <ArrowUp className="size-3.5" aria-hidden />
                            ) : sorted === 'desc' ? (
                              <ArrowDown className="size-3.5" aria-hidden />
                            ) : (
                              <ArrowUpDown className="size-3.5 opacity-50" aria-hidden />
                            )}
                          </button>
                        ) : (
                          <table.FlexRender header={header} />
                        )}
                      </TH>
                    );
                  })}
                </TR>
              ))}
            </THead>
            <TBody>
              {visibleRows.map((row) => (
                <TR
                  key={row.id}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  className={cn('hover:bg-accent/50', onRowClick && 'cursor-pointer')}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TD key={cell.id} className={colClass(cell.column.columnDef)}>
                      <table.FlexRender cell={cell} />
                    </TD>
                  ))}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {pagination && !error && (pagination.hasNext || pagination.hasPrev) && (
        <nav aria-label="Pagination" className="flex items-center justify-end gap-2">
          {pagination.page != null && (
            <span className="mr-1 text-sm text-muted-foreground tabular-nums">
              Page {pagination.page}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={!pagination.hasPrev || pagination.isFetching}
            onClick={pagination.onPrev}
          >
            <ChevronLeft aria-hidden /> Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!pagination.hasNext || pagination.isFetching}
            onClick={pagination.onNext}
          >
            Next <ChevronRight aria-hidden />
          </Button>
        </nav>
      )}
    </div>
  );
}

// A new [] on every render would invalidate TanStack Table's row models.
const STABLE_EMPTY: never[] = [];

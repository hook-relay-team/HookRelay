import { zodResolver } from '@hookform/resolvers/zod';
import { Archive, ArchiveRestore, ListTree, Pencil, Plus, Trash2 } from '@/components/icons';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Badge,
  Button,
  columnHelper,
  ConfirmDialog,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenuItem,
  DropdownMenuSeparator,
  EmptyState,
  Form,
  FormError,
  InputField,
  JsonViewer,
  PageHeader,
  RelativeTime,
  RowActions,
  TextareaField,
} from '@/components';
import { errorMessage, fieldErrors } from '@/lib/api';
import { useDialogParam } from '@/lib/use-filter-params';
import type { EventType } from '@/types';
import { useCreateEventType, useDeleteEventType, useEventTypes, useUpdateEventType } from './api';

// Mirrors backend/src/schemas/event-type.ts
const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name, e.g. invoice.paid')
    .regex(/^[a-zA-Z0-9_.:-]{1,128}$/, 'Use letters, digits and . _ : - (max 128)'),
  description: z.string().max(500, 'Use at most 500 characters'),
  examplePayload: z.string().refine((v) => {
    if (!v.trim()) return true;
    try {
      const parsed: unknown = JSON.parse(v);
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
    } catch {
      return false;
    }
  }, 'Enter a JSON object, e.g. { "invoiceId": "inv_1" }'),
});
type Values = z.infer<typeof schema>;

function EventTypeDialog({
  open,
  onOpenChange,
  eventType,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  eventType?: EventType;
}) {
  const create = useCreateEventType();
  const update = useUpdateEventType();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', description: '', examplePayload: '' },
  });
  useEffect(() => {
    if (!open) return;
    form.reset({
      name: eventType?.name ?? '',
      description: eventType?.description ?? '',
      examplePayload: eventType?.examplePayload
        ? JSON.stringify(eventType.examplePayload, null, 2)
        : '',
    });
  }, [open, eventType, form]);

  const onError = (err: unknown) => {
    const issues = fieldErrors(err);
    if (!issues.length) {
      form.setError('root.server', { message: errorMessage(err) });
      return;
    }
    for (const i of issues) {
      const f = i.path.split('.')[0] as keyof Values;
      if (f in schema.shape) form.setError(f, { message: i.message });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{eventType ? 'Edit event type' : 'New event type'}</DialogTitle>
          <DialogDescription>
            Event types let endpoints subscribe to just the events they care about. You can still
            send events that are not in the catalog.
          </DialogDescription>
        </DialogHeader>
        <Form
          form={form}
          onSubmit={(v) => {
            const example = v.examplePayload.trim()
              ? (JSON.parse(v.examplePayload) as Record<string, unknown>)
              : undefined;
            const done = () => {
              toast.success(eventType ? 'Event type updated' : 'Event type created');
              onOpenChange(false);
            };
            if (eventType) {
              update.mutate(
                {
                  typeId: eventType.id,
                  description: v.description,
                  examplePayload: example ?? null,
                },
                { onSuccess: done, onError },
              );
            } else {
              create.mutate(
                {
                  name: v.name.trim(),
                  description: v.description || undefined,
                  examplePayload: example,
                },
                { onSuccess: done, onError },
              );
            }
          }}
        >
          <InputField<Values>
            name="name"
            label="Name"
            required
            mono
            placeholder="invoice.paid"
            description={
              eventType ? 'Names cannot be changed. Create a new type instead.' : undefined
            }
          />
          <TextareaField<Values>
            name="description"
            label="Description"
            rows={2}
            placeholder="An invoice was paid in full"
          />
          <TextareaField<Values>
            name="examplePayload"
            label="Example payload"
            mono
            rows={6}
            placeholder={'{\n  "invoiceId": "inv_1042",\n  "amount": 4900\n}'}
          />
          <FormError message={form.formState.errors.root?.server?.message} />
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" loading={create.isPending || update.isPending}>
              {eventType ? 'Save changes' : 'Create event type'}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

const col = columnHelper<EventType>();

export function EventTypesPage() {
  const q = useEventTypes();
  const update = useUpdateEventType();
  const del = useDeleteEventType();
  const [creating, setCreating] = useDialogParam();
  const [editing, setEditing] = useState<EventType | null>(null);
  const [viewing, setViewing] = useState<EventType | null>(null);
  const [deleting, setDeleting] = useState<EventType | null>(null);
  const columns = col.columns([
    col.accessor('name', {
      header: 'Name',
      enableHiding: false,
      cell: (c) => (
        <span
          className="block max-w-[7.5rem] truncate font-mono text-[13px] font-medium min-[400px]:max-w-none"
          title={c.getValue()}
        >
          {c.getValue()}
        </span>
      ),
    }),
    col.accessor('description', {
      header: 'Description',
      enableSorting: false,
      meta: { className: 'hidden xl:table-cell' },
      cell: (c) => (
        <span className="line-clamp-1 max-w-sm text-muted-foreground">{c.getValue() || '–'}</span>
      ),
    }),
    col.display({
      id: 'state',
      header: 'State',
      cell: ({ row }) => (
        <span className="flex flex-wrap gap-1">
          {row.original.archived ? (
            <Badge tone="neutral">Archived</Badge>
          ) : (
            <Badge tone="success">Active</Badge>
          )}
          {row.original.examplePayload && (
            <Button
              variant="ghost"
              size="sm"
              className="h-5 px-1.5 text-xs"
              onClick={() => setViewing(row.original)}
            >
              Example
            </Button>
          )}
        </span>
      ),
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
        const t = row.original;
        return (
          <RowActions label={`Actions for ${t.name}`}>
            <DropdownMenuItem onSelect={() => setEditing(t)}>
              <Pencil aria-hidden /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                update.mutate(
                  { typeId: t.id, archived: !t.archived },
                  {
                    onSuccess: () =>
                      toast.success(t.archived ? 'Event type restored' : 'Event type archived'),
                    onError: (e) => toast.error(errorMessage(e)),
                  },
                )
              }
            >
              {t.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
              {t.archived ? 'Restore' : 'Archive'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => setDeleting(t)}>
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
        title="Event types"
        description="The catalog of events your product sends. Endpoints can subscribe to specific types."
        actions={
          <Button variant="brand" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New event type
          </Button>
        }
      />
      <DataTable
        caption="Event types"
        columns={columns}
        data={q.data}
        getRowId={(t) => t.id}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => void q.refetch()}
        columnToggle={false}
        empty={
          <EmptyState
            icon={ListTree}
            title="No event types yet"
            description="Add the events you send, like invoice.paid, so endpoints can subscribe to exactly those."
            action={
              <Button variant="brand" onClick={() => setCreating(true)}>
                <Plus aria-hidden /> Add your first event type
              </Button>
            }
          />
        }
      />
      <EventTypeDialog
        open={creating || !!editing}
        eventType={editing ?? undefined}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false);
            setEditing(null);
          }
        }}
      />
      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-mono">{viewing?.name}</DialogTitle>
            <DialogDescription>Example payload</DialogDescription>
          </DialogHeader>
          {viewing?.examplePayload && (
            <JsonViewer
              data={viewing.examplePayload}
              defaultExpandDepth={4}
              label="Example payload"
            />
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        destructive
        title="Delete this event type?"
        description={
          <>
            <span className="font-mono text-[13px]">{deleting?.name}</span> is removed from the
            catalog. Endpoints that already subscribe to it keep working, and past events are
            untouched.
          </>
        }
        confirmLabel="Delete event type"
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await del.mutateAsync(deleting.id);
            toast.success('Event type deleted');
          } catch (e) {
            toast.error(errorMessage(e));
            throw e;
          }
        }}
      />
    </>
  );
}

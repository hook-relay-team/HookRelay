import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Plus, Trash2 } from '@/components/icons';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Badge,
  Banner,
  Button,
  CodeBlock,
  columnHelper,
  ConfirmDialog,
  CopyButton,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenuItem,
  EmptyState,
  Form,
  FormError,
  InputField,
  PageHeader,
  RelativeTime,
  RowActions,
  Section,
} from '@/components';
import { sendTabs } from '@/features/docs/snippets';
import { errorMessage } from '@/lib/api';
import { useDialogParam } from '@/lib/use-filter-params';
import type { ApiKey, CreatedApiKey } from '@/types';
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from './api';

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Name the key so you can recognise it later')
    .max(100, 'Use at most 100 characters'),
});
type Values = z.infer<typeof schema>;

function CreateKeyDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (k: CreatedApiKey) => void;
}) {
  const create = useCreateApiKey();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: '' } });
  useEffect(() => {
    if (open) form.reset({ name: '' });
  }, [open, form]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create API key</DialogTitle>
          <DialogDescription>
            Use one key per service so you can revoke them independently.
          </DialogDescription>
        </DialogHeader>
        <Form
          form={form}
          onSubmit={(v) =>
            create.mutate(v, {
              onSuccess: (k) => {
                onOpenChange(false);
                onCreated(k);
              },
              onError: (e) => form.setError('root.server', { message: errorMessage(e) }),
            })
          }
        >
          <InputField<Values> name="name" label="Name" required placeholder="Production backend" />
          <FormError message={form.formState.errors.root?.server?.message} />
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" loading={create.isPending}>
              Create key
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/** Shown once, right after creation. The full key is never retrievable again. */
function NewKeyDialog({
  created,
  onClose,
}: {
  created: CreatedApiKey | null;
  onClose: () => void;
}) {
  const [saved, setSaved] = useState(false);
  return (
    <Dialog open={!!created} onOpenChange={(o) => !o && saved && onClose()}>
      <DialogContent
        className="max-w-xl"
        showClose={false}
        onInteractOutside={(e) => !saved && e.preventDefault()}
        onEscapeKeyDown={(e) => !saved && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Copy your API key</DialogTitle>
          <DialogDescription>
            This is the only time the full key is shown. We store only a hash, so it cannot be
            recovered. If you lose it, create a new one.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-1 rounded-md border bg-muted/40 py-1 pr-1 pl-3">
          <code className="min-w-0 flex-1 truncate font-mono text-[13px]" aria-label="API key">
            {created?.key}
          </code>
          <CopyButton value={created?.key ?? ''} label="Copy API key" />
        </div>
        <Banner tone="warning" title="Treat it like a password">
          Keep it on your server. Never put it in browser code or a public repository.
        </Banner>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--brand)]"
            checked={saved}
            onChange={(e) => setSaved(e.target.checked)}
          />
          I have copied the key somewhere safe
        </label>
        <DialogFooter>
          <Button variant="brand" disabled={!saved} onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const col = columnHelper<ApiKey>();

export function ApiKeysPage() {
  const q = useApiKeys();
  const revoke = useRevokeApiKey();
  const [creating, setCreating] = useDialogParam();
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  const columns = col.columns([
    col.accessor('name', {
      header: 'Name',
      enableHiding: false,
      cell: (c) => (
        <div className="min-w-0">
          <span
            className="block max-w-[9rem] truncate font-medium sm:max-w-none"
            title={c.getValue()}
          >
            {c.getValue()}
          </span>
          {/* On phones the Key column is hidden to save width, so show the prefix here instead. */}
          <code className="mt-0.5 block font-mono text-xs text-muted-foreground sm:hidden">
            {c.row.original.prefix}…
          </code>
        </div>
      ),
    }),
    col.accessor('prefix', {
      header: 'Key',
      enableSorting: false,
      meta: { className: 'hidden sm:table-cell' },
      cell: (c) => (
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{c.getValue()}…</code>
      ),
    }),
    col.accessor('lastUsedAt', {
      header: 'Last used',
      meta: { className: 'hidden sm:table-cell' },
      cell: (c) => (
        <RelativeTime value={c.getValue()} empty="Never" className="text-muted-foreground" />
      ),
    }),
    col.accessor('createdAt', {
      header: 'Created',
      sortFn: 'datetime',
      meta: { className: 'hidden xl:table-cell' },
      cell: (c) => <RelativeTime value={c.getValue()} className="text-muted-foreground" />,
    }),
    col.display({
      id: 'state',
      header: 'Status',
      cell: ({ row }) =>
        row.original.revokedAt ? (
          <Badge tone="danger">Revoked</Badge>
        ) : (
          <Badge tone="success">Active</Badge>
        ),
    }),
    col.display({
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      cell: ({ row }) =>
        row.original.revokedAt ? null : (
          <RowActions label={`Actions for ${row.original.name}`}>
            <DropdownMenuItem destructive onSelect={() => setRevoking(row.original)}>
              <Trash2 aria-hidden /> Revoke
            </DropdownMenuItem>
          </RowActions>
        ),
    }),
  ]);

  return (
    <>
      <PageHeader
        title="API keys"
        description="Keys authenticate the API you use to send events."
        actions={
          <Button variant="brand" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> Create API key
          </Button>
        }
      />
      <div className="space-y-8">
        <DataTable
          caption="API keys"
          columns={columns}
          data={q.data}
          getRowId={(k) => k.id}
          isLoading={q.isLoading}
          error={q.error}
          onRetry={() => void q.refetch()}
          columnToggle={false}
          empty={
            <EmptyState
              icon={KeyRound}
              title="No API keys yet"
              description="Create a key to start sending events from your backend."
              action={
                <Button variant="brand" onClick={() => setCreating(true)}>
                  <Plus aria-hidden /> Create your first key
                </Button>
              }
            />
          }
        />
        <Section
          title="Send an event"
          description="Authenticate with a key in the Authorization header."
        >
          <CodeBlock tabs={sendTabs(window.location.origin)} />
        </Section>
      </div>
      <CreateKeyDialog open={creating} onOpenChange={setCreating} onCreated={setCreated} />
      <NewKeyDialog key={created?.id} created={created} onClose={() => setCreated(null)} />
      <ConfirmDialog
        open={!!revoking}
        onOpenChange={(o) => !o && setRevoking(null)}
        destructive
        title="Revoke this API key?"
        description={
          <>
            Requests using <strong>{revoking?.name}</strong> ({revoking?.prefix}…) will be rejected
            immediately. This cannot be undone.
          </>
        }
        confirmLabel="Revoke key"
        onConfirm={async () => {
          if (!revoking) return;
          try {
            await revoke.mutateAsync(revoking.id);
            toast.success('API key revoked');
          } catch (e) {
            toast.error(errorMessage(e));
            throw e;
          }
        }}
      />
    </>
  );
}

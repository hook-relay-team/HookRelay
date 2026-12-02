import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Form,
  FormError,
  InputField,
  KeyValueField,
  MultiSelectField,
  NumberField,
  SwitchField,
  TextareaField,
} from '@/components';
import { useEventTypes } from '@/features/event-types/api';
import { errorMessage, fieldErrors } from '@/lib/api';
import type { Endpoint } from '@/types';
import { useCreateEndpoint, useUpdateEndpoint } from './api';
import {
  defaultEndpointValues,
  endpointSchema,
  toEndpointBody,
  type EndpointValues,
} from './schemas';

const toValues = (e: Endpoint): EndpointValues => ({
  url: e.url,
  description: e.description,
  eventTypes: e.eventTypes,
  headers: e.headers,
  timeoutSec: Math.round(e.timeoutMs / 1000),
  rateLimitPerSec: e.rateLimitPerSec,
  enabled: e.enabled,
});

/** Create (no `endpoint`) or edit an endpoint. */
export function EndpointFormDialog({
  open,
  onOpenChange,
  endpoint,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  endpoint?: Endpoint;
  onSaved?: (endpoint: Endpoint) => void;
}) {
  const create = useCreateEndpoint();
  const update = useUpdateEndpoint(endpoint?.id ?? '');
  const eventTypes = useEventTypes();
  const pending = create.isPending || update.isPending;

  const form = useForm<EndpointValues>({
    resolver: zodResolver(endpointSchema),
    defaultValues: endpoint ? toValues(endpoint) : defaultEndpointValues,
  });
  // Fresh values each time the dialog opens (the endpoint may have changed since).
  useEffect(() => {
    if (open) form.reset(endpoint ? toValues(endpoint) : defaultEndpointValues);
  }, [open, endpoint, form]);

  // Offer the catalog, plus anything already subscribed that is no longer in it.
  const known = new Set((eventTypes.data ?? []).filter((t) => !t.archived).map((t) => t.name));
  const options = [...known, ...(endpoint?.eventTypes ?? []).filter((t) => !known.has(t))].map(
    (name) => ({
      value: name,
      label: name,
    }),
  );

  const onError = (err: unknown) => {
    const issues = fieldErrors(err);
    for (const i of issues) {
      const field =
        i.path.split('.')[0] === 'timeoutMs'
          ? 'timeoutSec'
          : (i.path.split('.')[0] as keyof EndpointValues);
      if (field in defaultEndpointValues) form.setError(field, { message: i.message });
    }
    if (!issues.length) form.setError('root.server', { message: errorMessage(err) });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{endpoint ? 'Edit endpoint' : 'Add endpoint'}</DialogTitle>
          <DialogDescription>
            {endpoint
              ? 'Changes apply to the next delivery.'
              : 'We POST signed JSON to this URL whenever a matching event arrives.'}
          </DialogDescription>
        </DialogHeader>
        <Form
          form={form}
          onSubmit={(values) => {
            const body = toEndpointBody(values);
            const done = (saved: Endpoint) => {
              onOpenChange(false);
              onSaved?.(saved);
            };
            if (endpoint) update.mutate(body, { onSuccess: done, onError });
            else create.mutate(body, { onSuccess: done, onError });
          }}
        >
          <InputField<EndpointValues>
            name="url"
            label="Endpoint URL"
            required
            mono
            placeholder="https://example.com/webhooks"
            description="Must be HTTPS. Private and internal addresses are blocked."
          />
          <TextareaField<EndpointValues>
            name="description"
            label="Description"
            rows={2}
            placeholder="Billing service"
          />
          <MultiSelectField<EndpointValues>
            name="eventTypes"
            label="Event types"
            allLabel="All event types"
            options={options}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField<EndpointValues>
              name="timeoutSec"
              label="Timeout"
              suffix="seconds"
              min={1}
              max={60}
            />
            <NumberField<EndpointValues>
              name="rateLimitPerSec"
              label="Rate limit"
              suffix="per second"
              min={1}
              max={1000}
            />
          </div>
          <KeyValueField<EndpointValues>
            name="headers"
            label="Custom headers"
            addLabel="Add header"
          />
          <SwitchField<EndpointValues>
            name="enabled"
            label="Enabled"
            description="Disabled endpoints receive no new events."
          />
          <FormError message={form.formState.errors.root?.server?.message} />
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" loading={pending}>
              {endpoint ? 'Save changes' : 'Add endpoint'}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

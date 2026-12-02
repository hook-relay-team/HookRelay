import { zodResolver } from '@hookform/resolvers/zod';
import { Activity, Inbox, Pencil, Send, Trash2 } from '@/components/icons';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  AttemptTimeline,
  Badge,
  Banner,
  Button,
  Card,
  CardContent,
  chartColors,
  ChartCard,
  ChartSkeleton,
  CodeBlock,
  columnHelper,
  ConfirmDialog,
  Container,
  CopyButton,
  DataTable,
  DateRangePicker,
  DropdownMenuItem,
  EmptyState,
  ErrorState,
  FilterBar,
  Form,
  HealthIndicator,
  HttpStatusBadge,
  IdBadge,
  InputField,
  JsonViewer,
  KeyValueField,
  KeyValueList,
  MultiSelectField,
  NumberField,
  PageHeader,
  RowActions,
  SearchInput,
  Section,
  SecretField,
  SelectField,
  SelectFilter,
  StatCard,
  StatCardsSkeleton,
  StatusBadge,
  SwitchField,
  TableSkeleton,
  TextareaField,
  ThemeToggle,
  useCursorPagination,
  type DateRange,
} from '@/components';
import type { DeliveryAttempt, DeliveryStatus } from '@/types';

const attempts: DeliveryAttempt[] = [
  {
    id: 'a1',
    attempt: 1,
    success: false,
    requestHeaders: {
      'content-type': 'application/json',
      'webhook-id': 'msg_1',
      'webhook-signature': 'v1,abc=',
    },
    requestBody: '{"type":"invoice.paid","data":{"amount":4900}}',
    responseStatus: 503,
    responseHeaders: { 'retry-after': '30' },
    responseBody: 'Service Unavailable',
    durationMs: 412,
    error: null,
    createdAt: new Date(Date.now() - 600_000).toISOString(),
  },
  {
    id: 'a2',
    attempt: 2,
    success: false,
    requestHeaders: { 'content-type': 'application/json' },
    requestBody: '{"type":"invoice.paid"}',
    responseStatus: null,
    responseHeaders: {},
    responseBody: null,
    durationMs: 15000,
    error: { type: 'timeout', message: 'Request timed out' },
    createdAt: new Date(Date.now() - 300_000).toISOString(),
  },
  {
    id: 'a3',
    attempt: 3,
    success: true,
    requestHeaders: { 'content-type': 'application/json' },
    requestBody: '{"type":"invoice.paid","data":{"amount":4900}}',
    responseStatus: 200,
    responseHeaders: { 'content-type': 'application/json' },
    responseBody: '{"ok":true}',
    durationMs: 96,
    error: null,
    createdAt: new Date(Date.now() - 20_000).toISOString(),
  },
];

interface Row {
  id: string;
  url: string;
  status: DeliveryStatus;
  http: number | null;
  latency: number;
}
const rows: Row[] = [
  {
    id: 'dlv_1',
    url: 'https://api.acme.dev/webhooks',
    status: 'succeeded',
    http: 200,
    latency: 112,
  },
  {
    id: 'dlv_2',
    url: 'https://billing.acme.dev/hook',
    status: 'retrying',
    http: 503,
    latency: 430,
  },
  { id: 'dlv_3', url: 'https://crm.acme.dev/events', status: 'dead', http: 500, latency: 1280 },
  { id: 'dlv_4', url: 'https://hooks.zapier.com/abc', status: 'pending', http: null, latency: 0 },
];
const col = columnHelper<Row>();
const columns = col.columns([
  col.accessor('url', {
    header: 'Endpoint',
    cell: (c) => <span className="font-mono text-[13px]">{c.getValue()}</span>,
  }),
  col.accessor('status', {
    header: 'Status',
    cell: (c) => <StatusBadge kind="delivery" status={c.getValue()} />,
  }),
  col.accessor('http', {
    header: 'HTTP',
    cell: (c) => <HttpStatusBadge status={c.getValue()} error="no response" />,
  }),
  col.accessor('latency', {
    header: 'Latency',
    cell: (c) => <span className="tabular-nums">{c.getValue()} ms</span>,
  }),
  col.display({
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    enableHiding: false,
    cell: (c) => (
      <RowActions label={`Actions for ${c.row.original.id}`}>
        <DropdownMenuItem>
          <Pencil aria-hidden /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem destructive>
          <Trash2 aria-hidden /> Delete
        </DropdownMenuItem>
      </RowActions>
    ),
  }),
]);

const series = Array.from({ length: 24 }, (_, i) => ({
  t: `${String(i).padStart(2, '0')}:00`,
  ok: 40 + Math.round(Math.sin(i / 3) * 14 + i),
  fail: Math.round(2 + Math.abs(Math.cos(i / 2)) * 4),
  p50: 90 + Math.round(Math.sin(i / 4) * 25),
  p95: 260 + Math.round(Math.cos(i / 3) * 90),
}));

const demoSchema = z.object({
  url: z.string().url('Enter a full URL, e.g. https://example.com/hook'),
  description: z.string().max(200),
  timeout: z.number().min(1, 'At least 1 second').max(60),
  eventTypes: z.array(z.string()),
  headers: z.array(z.object({ key: z.string(), value: z.string() })),
  region: z.string().min(1, 'Choose a region'),
  enabled: z.boolean(),
});
type DemoValues = z.infer<typeof demoSchema>;

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Section title={title} id={title.toLowerCase().replace(/\W+/g, '-')}>
      {children}
    </Section>
  );
}

export function GalleryPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [range, setRange] = useState<DateRange>({});
  const [rotating, setRotating] = useState(false);
  const pager = useCursorPagination();
  const form = useForm<DemoValues>({
    resolver: zodResolver(demoSchema),
    defaultValues: {
      url: 'not-a-url',
      description: '',
      timeout: 15,
      eventTypes: [],
      headers: [{ key: 'X-Team', value: 'billing' }],
      region: '',
      enabled: true,
    },
    mode: 'onChange',
  });
  void form.trigger();

  return (
    <div className="min-h-dvh bg-background">
      <div className="sticky top-0 z-30 flex items-center justify-between border-b bg-background/95 px-4 py-2 backdrop-blur-sm sm:px-6">
        <span className="text-sm font-medium">Component gallery (dev only)</span>
        <ThemeToggle />
      </div>
      <Container className="space-y-12 py-8">
        <PageHeader
          title="Components"
          description="Every reusable component, in the active theme."
          actions={<Button>Primary action</Button>}
        />

        <Block title="Buttons and badges">
          <div className="flex flex-wrap items-center gap-2">
            <Button>Default</Button>
            <Button variant="brand">Brand</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button variant="link">Link</Button>
            <Button loading>Saving</Button>
            <Button disabled>Disabled</Button>
            <Button size="icon" variant="outline" aria-label="Send">
              <Send aria-hidden />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['pending', 'delivering', 'succeeded', 'retrying', 'failed', 'dead'] as const).map(
              (s) => (
                <StatusBadge key={s} kind="delivery" status={s} />
              ),
            )}
            <StatusBadge kind="endpoint" status="enabled" />
            <StatusBadge kind="endpoint" status="disabled" />
            <StatusBadge kind="endpoint" status="auto-disabled" />
            <HttpStatusBadge status={200} /> <HttpStatusBadge status={301} />{' '}
            <HttpStatusBadge status={404} /> <HttpStatusBadge status={502} />
            <HttpStatusBadge status={null} error="timeout" />
            <Badge tone="brand">brand</Badge> <Badge tone="outline">outline</Badge>
          </div>
          <div className="flex flex-wrap gap-6">
            <HealthIndicator health="healthy" detail="99.8%" />
            <HealthIndicator health="degraded" detail="91%" />
            <HealthIndicator health="failing" detail="42%" />
            <HealthIndicator health="disabled" />
            <HealthIndicator health="unknown" />
          </div>
        </Block>

        <Block title="Stat cards and charts">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Events (24h)" value="12,408" hint="+8% vs yesterday" icon={Activity} />
            <StatCard label="Success rate" value="99.2%" tone="success" />
            <StatCard label="p95 latency" value="284 ms" />
            <StatCard label="Failing endpoints" value="2" tone="danger" icon={Inbox} />
          </div>
          <StatCardsSkeleton count={4} />
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Deliveries over time" description="Succeeded vs failed attempts">
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={series}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis
                    dataKey="t"
                    stroke={chartColors.text}
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    interval={3}
                  />
                  <YAxis
                    stroke={chartColors.text}
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    width={32}
                  />
                  <RTooltip
                    contentStyle={{
                      background: 'var(--popover)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      color: 'var(--popover-foreground)',
                    }}
                  />
                  <Area
                    dataKey="ok"
                    name="Succeeded"
                    stackId="1"
                    stroke={chartColors.success}
                    fill={chartColors.success}
                    fillOpacity={0.25}
                  />
                  <Area
                    dataKey="fail"
                    name="Failed"
                    stackId="1"
                    stroke={chartColors.failure}
                    fill={chartColors.failure}
                    fillOpacity={0.35}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard title="Latency" description="p50 and p95 in ms">
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={series}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis
                    dataKey="t"
                    stroke={chartColors.text}
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    interval={3}
                  />
                  <YAxis
                    stroke={chartColors.text}
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    width={36}
                  />
                  <RTooltip
                    contentStyle={{
                      background: 'var(--popover)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      color: 'var(--popover-foreground)',
                    }}
                  />
                  <Line
                    dataKey="p50"
                    name="p50"
                    stroke={chartColors.p50}
                    dot={false}
                    strokeWidth={2}
                  />
                  <Line
                    dataKey="p95"
                    name="p95"
                    stroke={chartColors.p95}
                    dot={false}
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
          <ChartCard title="Loading" loading>
            <ChartSkeleton />
          </ChartCard>
        </Block>

        <Block title="Data table, filters and pagination">
          <DataTable
            caption="Example deliveries"
            columns={columns}
            data={rows}
            search={search}
            getRowId={(r) => r.id}
            toolbar={
              <FilterBar
                activeCount={(status ? 1 : 0) + (range.from || range.to ? 1 : 0)}
                onClear={() => {
                  setStatus(undefined);
                  setRange({});
                }}
              >
                <SearchInput value={search} onSearch={setSearch} placeholder="Search endpoints…" />
                <SelectFilter
                  label="Status"
                  value={status}
                  onChange={setStatus}
                  options={[
                    { value: 'succeeded', label: 'Succeeded' },
                    { value: 'dead', label: 'Dead' },
                  ]}
                />
                <DateRangePicker value={range} onChange={setRange} />
              </FilterBar>
            }
            pagination={pager.props('next')}
          />
          <Card>
            <TableSkeleton rows={3} />
          </Card>
          <Card>
            <EmptyState
              icon={Inbox}
              title="No deliveries yet"
              description="Send your first event to see it here."
              action={<Button variant="brand">Send test event</Button>}
            />
          </Card>
          <Card>
            <ErrorState error="Network request failed" onRetry={() => toast('Retrying…')} />
          </Card>
        </Block>

        <Block title="Code, secrets and IDs">
          <SecretField
            label="signing secret"
            onReveal={async () => 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw'}
            onRotate={() => {
              setRotating(true);
              setTimeout(() => setRotating(false), 800);
            }}
            rotating={rotating}
          />
          <div className="flex flex-wrap items-center gap-3">
            <IdBadge id="6b0b26258924f86dc387a4e3" />
            <CopyButton value="hello" />
          </div>
          <CodeBlock
            tabs={[
              {
                id: 'curl',
                label: 'cURL',
                language: 'bash',
                code: 'curl -X POST https://api.hookrelay.dev/api/v1/events \\\n  -H "Authorization: Bearer hr_live_xxx" \\\n  -d \'{"eventType":"invoice.paid","payload":{"id":1}}\'',
              },
              {
                id: 'node',
                label: 'Node.js',
                language: 'javascript',
                code: "const res = await fetch(url, {\n  method: 'POST',\n  headers: { Authorization: `Bearer ${key}` },\n  body: JSON.stringify({ eventType: 'invoice.paid', payload }),\n});",
              },
              {
                id: 'py',
                label: 'Python',
                language: 'python',
                code: 'import requests\nrequests.post(url, json={"eventType": "invoice.paid", "payload": {}})',
              },
            ]}
          />
          <JsonViewer
            data={{
              id: 'evt_1',
              type: 'invoice.paid',
              data: {
                amount: 4900,
                currency: 'usd',
                lines: [{ sku: 'pro', qty: 1 }],
                paid: true,
                note: null,
              },
            }}
          />
          <KeyValueList
            items={[
              { label: 'Endpoint ID', value: '6b0b2625', mono: true, copy: '6b0b2625' },
              { label: 'Timeout', value: '15 s' },
            ]}
          />
        </Block>

        <Block title="Attempt timeline">
          <Card>
            <CardContent>
              <AttemptTimeline attempts={attempts} />
            </CardContent>
          </Card>
        </Block>

        <Block title="Feedback">
          <div className="grid gap-3">
            <Banner tone="info" title="Heads up">
              Informational banner with some detail text.
            </Banner>
            <Banner tone="success" title="Endpoint verified">
              Your receiver answered with 200.
            </Banner>
            <Banner
              tone="warning"
              title="Endpoint auto-disabled"
              action={
                <Button size="sm" variant="outline">
                  Re-enable
                </Button>
              }
            >
              20 consecutive failures within 24h.
            </Banner>
            <Banner tone="danger" title="Delivery failed" onDismiss={() => undefined}>
              Connection refused.
            </Banner>
          </div>
          <div className="flex flex-wrap gap-2">
            <ConfirmDialog
              trigger={<Button variant="danger">Delete project…</Button>}
              destructive
              title="Delete this project?"
              description="All endpoints, events and logs are permanently removed."
              confirmText="Acme Payments"
              confirmLabel="Delete project"
              onConfirm={async () => {
                await new Promise((r) => setTimeout(r, 600));
                toast.success('Deleted (demo)');
              }}
            />
            <Button variant="outline" onClick={() => toast.success('Saved')}>
              Success toast
            </Button>
            <Button variant="outline" onClick={() => toast.error('Something failed')}>
              Error toast
            </Button>
          </div>
        </Block>

        <Block title="Form fields">
          <Card>
            <CardContent>
              <Form
                form={form}
                onSubmit={() => toast.success('Valid!')}
                className="grid max-w-xl gap-4"
              >
                <InputField<DemoValues>
                  name="url"
                  label="Endpoint URL"
                  required
                  mono
                  description="Must be HTTPS in production."
                />
                <TextareaField<DemoValues> name="description" label="Description" rows={2} />
                <NumberField<DemoValues>
                  name="timeout"
                  label="Timeout"
                  suffix="seconds"
                  min={1}
                  max={60}
                />
                <SelectField<DemoValues>
                  name="region"
                  label="Region"
                  options={[
                    { value: 'eu', label: 'Europe' },
                    { value: 'us', label: 'United States' },
                  ]}
                  required
                />
                <MultiSelectField<DemoValues>
                  name="eventTypes"
                  label="Event types"
                  allLabel="All event types"
                  options={[
                    { value: 'invoice.paid', label: 'invoice.paid' },
                    { value: 'invoice.failed', label: 'invoice.failed' },
                    { value: 'customer.created', label: 'customer.created' },
                  ]}
                />
                <KeyValueField<DemoValues> name="headers" label="Custom headers" />
                <SwitchField<DemoValues>
                  name="enabled"
                  label="Enabled"
                  description="Disabled endpoints receive no events."
                />
                <div>
                  <Button type="submit">Save endpoint</Button>
                </div>
              </Form>
            </CardContent>
          </Card>
        </Block>
      </Container>
    </div>
  );
}

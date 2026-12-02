import { zodResolver } from '@hookform/resolvers/zod';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  ConfirmDialog,
  DataTable,
  Form,
  InputField,
  KeyValueEditor,
  MultiSelectField,
  SecretField,
  Sidebar,
  ThemeProvider,
  ThemeToggle,
  TooltipProvider,
  columnHelper,
  type KeyValue,
} from '@/components';
import { LayoutDashboard, Link2 } from '@/components/icons';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';

const wrap = (ui: React.ReactElement) =>
  render(
    <ThemeProvider>
      <TooltipProvider>{ui}</TooltipProvider>
    </ThemeProvider>,
  );

// ------------------------------------------------------------------ DataTable
interface Row {
  id: string;
  name: string;
  count: number;
}
const data: Row[] = [
  { id: '1', name: 'Charlie', count: 30 },
  { id: '2', name: 'Alice', count: 10 },
  { id: '3', name: 'Bob', count: 20 },
];
const col = columnHelper<Row>();
const columns = col.columns([
  col.accessor('name', { header: 'Name' }),
  col.accessor('count', { header: 'Count' }),
]);
const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0]?.textContent);

describe('DataTable', () => {
  it('renders rows and sorts when a header is clicked', async () => {
    const user = userEvent.setup();
    wrap(<DataTable caption="People" columns={columns} data={data} getRowId={(r) => r.id} />);
    expect(screen.getByRole('table', { name: 'People' })).toBeInTheDocument();
    expect(names()).toEqual(['Charlie', 'Alice', 'Bob']);

    await user.click(screen.getByRole('button', { name: /name/i }));
    expect(names()).toEqual(['Alice', 'Bob', 'Charlie']);
    expect(screen.getByRole('columnheader', { name: /name/i })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );

    await user.click(screen.getByRole('button', { name: /name/i }));
    expect(names()).toEqual(['Charlie', 'Bob', 'Alice']);
    expect(screen.getByRole('columnheader', { name: /name/i })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });

  it('filters loaded rows by the search text and explains an empty result', () => {
    const { rerender } = wrap(
      <DataTable caption="People" columns={columns} data={data} search="ali" />,
    );
    expect(names()).toEqual(['Alice']);
    rerender(
      <ThemeProvider>
        <TooltipProvider>
          <DataTable caption="People" columns={columns} data={data} search="zzz" />
        </TooltipProvider>
      </ThemeProvider>,
    );
    expect(screen.getByText('No matches')).toBeInTheDocument();
  });

  it('lets users hide columns', async () => {
    const user = userEvent.setup();
    wrap(<DataTable caption="People" columns={columns} data={data} />);
    expect(screen.getByRole('columnheader', { name: /count/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /columns/i }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Count' }));
    await user.keyboard('{Escape}'); // the open menu marks the rest of the page aria-hidden
    expect(screen.queryByRole('columnheader', { name: /count/i })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /name/i })).toBeInTheDocument();
  });

  it('shows a skeleton while loading and an error with retry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = wrap(
      <DataTable caption="People" columns={columns} data={undefined} isLoading />,
    );
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <TooltipProvider>
          <DataTable
            caption="People"
            columns={columns}
            data={undefined}
            error={new Error('boom')}
            onRetry={onRetry}
          />
        </TooltipProvider>
      </ThemeProvider>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('boom');
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('drives cursor pagination through its buttons', async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();
    const onPrev = vi.fn();
    wrap(
      <DataTable
        caption="People"
        columns={columns}
        data={data}
        pagination={{ hasNext: true, hasPrev: false, onNext, onPrev, page: 1 }}
      />,
    );
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(onNext).toHaveBeenCalledOnce();
    expect(screen.getByText('Page 1')).toBeInTheDocument();
  });
});

// ------------------------------------------------------------------ SecretField
describe('SecretField', () => {
  it('stays masked until revealed, loads lazily, and can hide again', async () => {
    const user = userEvent.setup();
    const onReveal = vi.fn().mockResolvedValue('whsec_topsecret');
    wrap(<SecretField label="signing secret" onReveal={onReveal} />);
    expect(screen.queryByText('whsec_topsecret')).not.toBeInTheDocument();
    expect(screen.getByLabelText('signing secret (hidden)')).toBeInTheDocument();
    expect(onReveal).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Reveal signing secret' }));
    expect(await screen.findByText('whsec_topsecret')).toBeInTheDocument();
    expect(onReveal).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('button', { name: 'Hide signing secret' }));
    expect(screen.queryByText('whsec_topsecret')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reveal signing secret' }));
    expect(onReveal).toHaveBeenCalledOnce(); // cached after the first load
  });

  it('copies the real secret even while it is masked', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    wrap(<SecretField label="signing secret" value="whsec_abc" />);
    await user.click(screen.getByRole('button', { name: 'Copy signing secret' }));
    expect(write).toHaveBeenCalledWith('whsec_abc');
  });

  it('offers rotation and re-hides a new secret', async () => {
    const user = userEvent.setup();
    const onRotate = vi.fn();
    const { rerender } = wrap(
      <SecretField label="signing secret" value="whsec_old" onRotate={onRotate} />,
    );
    await user.click(screen.getByRole('button', { name: 'Reveal signing secret' }));
    expect(screen.getByText('whsec_old')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rotate signing secret' }));
    expect(onRotate).toHaveBeenCalledOnce();

    rerender(
      <ThemeProvider>
        <TooltipProvider>
          <SecretField label="signing secret" value="whsec_new" onRotate={onRotate} />
        </TooltipProvider>
      </ThemeProvider>,
    );
    expect(screen.queryByText('whsec_new')).not.toBeInTheDocument(); // never shown by surprise
    expect(screen.getByLabelText('signing secret (hidden)')).toBeInTheDocument();
  });
});

// ------------------------------------------------------------------ ThemeToggle
describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
  });

  it('applies and persists the chosen theme', async () => {
    const user = userEvent.setup();
    wrap(<ThemeToggle />);
    expect(document.documentElement).not.toHaveClass('dark');

    await user.click(screen.getByRole('button', { name: /theme/i }));
    await user.click(await screen.findByRole('menuitem', { name: /dark/i }));
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(localStorage.getItem('hr-theme')).toBe('dark');

    await user.click(screen.getByRole('button', { name: /theme/i }));
    await user.click(await screen.findByRole('menuitem', { name: /light/i }));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem('hr-theme')).toBe('light');
  });

  it('starts from the saved preference', () => {
    localStorage.setItem('hr-theme', 'dark');
    wrap(<ThemeToggle />);
    expect(document.documentElement).toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'Theme: dark' })).toBeInTheDocument();
  });
});

// ------------------------------------------------------------------ Forms
const schema = z.object({
  url: z.string().min(1, 'Enter a URL').url('Enter a valid URL'),
  eventTypes: z.array(z.string()),
});
type Values = z.infer<typeof schema>;

function DemoForm({ onSubmit }: { onSubmit: (v: Values) => void }) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { url: '', eventTypes: [] },
  });
  return (
    <Form form={form} onSubmit={onSubmit}>
      <InputField<Values>
        name="url"
        label="Endpoint URL"
        required
        description="Where we send events."
      />
      <MultiSelectField<Values>
        name="eventTypes"
        label="Event types"
        allLabel="All event types"
        options={[
          { value: 'invoice.paid', label: 'invoice.paid' },
          { value: 'customer.created', label: 'customer.created' },
        ]}
      />
      <button type="submit">Save</button>
    </Form>
  );
}

describe('forms', () => {
  it('shows accessible validation errors, then submits valid values', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<DemoForm onSubmit={onSubmit} />);

    const input = screen.getByLabelText(/endpoint url/i);
    expect(input).toHaveAccessibleDescription('Where we send events.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a URL');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(/Enter a URL/);
    expect(onSubmit).not.toHaveBeenCalled();

    await user.type(input, 'https://example.com/hook');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({
      url: 'https://example.com/hook',
      eventTypes: [],
    });
  });

  it('multi-select picks and removes options, and means "all" when empty', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<DemoForm onSubmit={onSubmit} />);
    const combo = screen.getByRole('combobox', { name: /event types/i });
    expect(combo).toHaveTextContent('All event types');

    await user.click(combo);
    await user.click(await screen.findByRole('option', { name: /invoice\.paid/ }));
    await user.keyboard('{Escape}');
    expect(combo).toHaveTextContent('invoice.paid');

    await user.click(screen.getByRole('button', { name: 'Remove invoice.paid' }));
    expect(combo).toHaveTextContent('All event types');
  });

  it('edits key-value rows (custom headers)', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [rows, setRows] = useState<KeyValue[]>([]);
      return <KeyValueEditor value={rows} onChange={setRows} />;
    }
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: /add header/i }));
    await user.type(screen.getByLabelText('Header name 1'), 'X-Team');
    await user.type(screen.getByLabelText('Value 1'), 'billing');
    expect(screen.getByLabelText('Header name 1')).toHaveValue('X-Team');
    await user.click(screen.getByRole('button', { name: 'Remove header name 1' }));
    expect(screen.queryByLabelText('Header name 1')).not.toBeInTheDocument();
  });
});

// ------------------------------------------------------------------ ConfirmDialog
describe('ConfirmDialog', () => {
  it('requires typing the confirmation text before a destructive action runs', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <ConfirmDialog
        trigger={<button>Delete project</button>}
        title="Delete project?"
        description="This cannot be undone."
        confirmText="acme"
        confirmLabel="Delete"
        destructive
        onConfirm={onConfirm}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Delete project' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Delete' });
    expect(confirm).toBeDisabled();

    await user.type(within(dialog).getByRole('textbox'), 'acm');
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox'), 'e');
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('can be cancelled without running the action', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        trigger={<button>Go</button>}
        title="Sure?"
        description="…"
        onConfirm={onConfirm}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Go' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

// ------------------------------------------------------------------ Sidebar
describe('Sidebar', () => {
  it('keeps the active highlight and an accessible name when collapsed', () => {
    render(
      <MemoryRouter initialEntries={['/p/1']}>
        <TooltipProvider>
          <Sidebar
            collapsed
            items={[
              { to: '/p/1', label: 'Overview', icon: LayoutDashboard, end: true },
              { to: '/p/1/endpoints', label: 'Endpoints', icon: Link2 },
            ]}
          />
        </TooltipProvider>
      </MemoryRouter>,
    );
    // Regression: NavLink's function className was stringified when wrapped by a Radix Slot.
    const active = screen.getByRole('link', { name: 'Overview' });
    expect(active).toHaveClass('bg-accent');
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Endpoints' })).not.toHaveClass('bg-accent');
  });
});

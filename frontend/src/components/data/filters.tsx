import { CalendarDays, Search, X } from '@/components/icons';
import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/controls';
import { Input, Label } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlays';
import { cn } from '@/lib/cn';

// ------------------------------------------------------------------ SearchInput
/** Debounced search box. Calls `onSearch` 300 ms after typing stops, or immediately on Enter. */
export function SearchInput({
  value,
  onSearch,
  placeholder = 'Search…',
  label = 'Search',
  className,
  delay = 300,
}: {
  value: string;
  onSearch: (v: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
  delay?: number;
}) {
  const [text, setText] = useState(value);
  // Follow the controlled value when it changes from outside (e.g. "Clear filters").
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onSearch(text), delay);
    return () => clearTimeout(t);
  }, [text, value, delay, onSearch]);

  return (
    <div className={cn('relative w-full max-w-xs', className)}>
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        value={text}
        placeholder={placeholder}
        aria-label={label}
        className="pr-8 pl-8 [&::-webkit-search-cancel-button]:hidden"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && onSearch(text)}
      />
      {text && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setText('');
            onSearch('');
          }}
          className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ SelectFilter + FilterBar
const ALL = '__all__';

export function SelectFilter({
  label,
  value,
  onChange,
  options,
  allLabel = 'All',
  className,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  options: { value: string; label: string }[];
  allLabel?: string;
  className?: string;
}) {
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : v)}>
      <SelectTrigger
        aria-label={label}
        className={cn('h-8 w-auto min-w-32 text-[13px]', className)}
      >
        <span className="text-muted-foreground">{label}:</span>
        <span className="ml-1">
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Layout for a row of filters, with a "Clear" button once any are active. */
export function FilterBar({
  children,
  activeCount = 0,
  onClear,
  className,
}: {
  children: React.ReactNode;
  activeCount?: number;
  onClear?: () => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Filters"
      className={cn('flex flex-wrap items-center gap-2', className)}
    >
      {children}
      {activeCount > 0 && onClear && (
        <Button variant="ghost" size="sm" onClick={onClear}>
          <X aria-hidden /> Clear filters
        </Button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ DateRangePicker
export interface DateRange {
  /** ISO timestamps */
  from?: string;
  to?: string;
}

const PRESETS = [
  { label: 'Last hour', ms: 3_600_000 },
  { label: 'Last 24 hours', ms: 86_400_000 },
  { label: 'Last 7 days', ms: 7 * 86_400_000 },
  { label: 'Last 30 days', ms: 30 * 86_400_000 },
] as const;

// <input type="datetime-local"> speaks local time without a zone; the API speaks ISO/UTC.
const toLocalInput = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : undefined);

const fmt = (iso: string) =>
  new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

export function DateRangePicker({
  value,
  onChange,
  className,
}: {
  value: DateRange;
  onChange: (v: DateRange) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const fromId = useId();
  const toId = useId();
  const active = value.from || value.to;
  const label = active
    ? `${value.from ? fmt(value.from) : 'Start'} – ${value.to ? fmt(value.to) : 'now'}`
    : 'Any time';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn('h-8 text-[13px] font-normal', className)}
        >
          <CalendarDays aria-hidden />
          <span className="text-muted-foreground">Date:</span> {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Choose a date range" className="w-80 space-y-4">
        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => (
            <Button
              key={p.label}
              variant="secondary"
              size="sm"
              onClick={() => {
                onChange({ from: new Date(Date.now() - p.ms).toISOString() });
                setOpen(false);
              }}
            >
              {p.label}
            </Button>
          ))}
        </div>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor={fromId}>From</Label>
            <Input
              id={fromId}
              type="datetime-local"
              value={toLocalInput(value.from)}
              onChange={(e) => onChange({ ...value, from: fromLocalInput(e.target.value) })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={toId}>To</Label>
            <Input
              id={toId}
              type="datetime-local"
              value={toLocalInput(value.to)}
              onChange={(e) => onChange({ ...value, to: fromLocalInput(e.target.value) })}
            />
          </div>
        </div>
        {active && (
          <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange({})}>
            Clear dates
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

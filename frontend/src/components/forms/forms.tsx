import { Check, ChevronsUpDown, Plus, Trash2, X } from '@/components/icons';
import { useId, useState } from 'react';
import {
  FormProvider,
  useController,
  useFormContext,
  type ControllerRenderProps,
  type FieldValues,
  type Path,
  type SubmitHandler,
  type UseFormReturn,
} from 'react-hook-form';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/components/ui/controls';
import { Input, Label, Textarea } from '@/components/ui/input';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/misc';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlays';
import { cn } from '@/lib/cn';

// ------------------------------------------------------------------ Form
/** Provides the react-hook-form context to the field components below and handles submit. */
export function Form<T extends FieldValues>({
  form,
  onSubmit,
  children,
  className,
  ...props
}: {
  form: UseFormReturn<T>;
  onSubmit: SubmitHandler<T>;
  children: React.ReactNode;
  className?: string;
} & Omit<React.ComponentProps<'form'>, 'onSubmit'>) {
  return (
    <FormProvider {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        className={cn('space-y-4', className)}
        {...props}
      >
        {children}
      </form>
    </FormProvider>
  );
}

/** Root-level error (e.g. "Invalid email or password") shown next to the submit button. */
export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger"
    >
      {message}
    </p>
  );
}

// ------------------------------------------------------------------ FormField
interface RenderArgs<T extends FieldValues> {
  field: ControllerRenderProps<T, Path<T>>;
  id: string;
  /** Spread onto the control: wires label, description, error and invalid state for assistive tech. */
  aria: {
    'aria-invalid': boolean;
    'aria-describedby': string | undefined;
    'aria-required': boolean | undefined;
  };
}

export interface FormFieldProps<T extends FieldValues> {
  name: Path<T>;
  label: string;
  description?: string;
  required?: boolean;
  className?: string;
  children: (args: RenderArgs<T>) => React.ReactNode;
}

export function FormField<T extends FieldValues>({
  name,
  label,
  description,
  required,
  className,
  children,
}: FormFieldProps<T>) {
  const { control } = useFormContext<T>();
  const { field, fieldState } = useController({ name, control });
  const id = useId();
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  const error = fieldState.error?.message;
  const describedBy =
    [description && descId, error && errId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={id}>
        {label}
        {required && (
          <span aria-hidden className="ml-0.5 text-danger">
            *
          </span>
        )}
      </Label>
      {children({
        field,
        id,
        aria: {
          'aria-invalid': !!error,
          'aria-describedby': describedBy,
          'aria-required': required || undefined,
        },
      })}
      {description && (
        <p id={descId} className="text-[13px] text-muted-foreground">
          {description}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

type Base<T extends FieldValues> = Omit<FormFieldProps<T>, 'children'>;

export function InputField<T extends FieldValues>({
  type,
  placeholder,
  autoComplete,
  mono,
  ...base
}: Base<T> & { type?: string; placeholder?: string; autoComplete?: string; mono?: boolean }) {
  return (
    <FormField {...base}>
      {({ field, id, aria }) => (
        <Input
          {...field}
          {...aria}
          id={id}
          type={type}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className={mono ? 'font-mono text-[13px]' : undefined}
          value={field.value ?? ''}
        />
      )}
    </FormField>
  );
}

/** For fields whose form value is a number. */
export function NumberField<T extends FieldValues>({
  min,
  max,
  suffix,
  ...base
}: Base<T> & { min?: number; max?: number; suffix?: string }) {
  return (
    <FormField {...base}>
      {({ field, id, aria }) => (
        <div className="flex items-center gap-2">
          <Input
            {...field}
            {...aria}
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            className="max-w-32 tabular-nums"
            value={field.value ?? ''}
            onChange={(e) =>
              field.onChange(e.target.value === '' ? undefined : Number(e.target.value))
            }
          />
          {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
        </div>
      )}
    </FormField>
  );
}

export function TextareaField<T extends FieldValues>({
  placeholder,
  rows,
  mono,
  ...base
}: Base<T> & { placeholder?: string; rows?: number; mono?: boolean }) {
  return (
    <FormField {...base}>
      {({ field, id, aria }) => (
        <Textarea
          {...field}
          {...aria}
          id={id}
          rows={rows}
          placeholder={placeholder}
          className={mono ? 'font-mono text-[13px]' : undefined}
          value={field.value ?? ''}
        />
      )}
    </FormField>
  );
}

export function SelectField<T extends FieldValues>({
  options,
  placeholder = 'Select…',
  ...base
}: Base<T> & { options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <FormField {...base}>
      {({ field, id, aria }) => (
        <Select value={field.value ?? ''} onValueChange={field.onChange} name={field.name}>
          <SelectTrigger id={id} onBlur={field.onBlur} ref={field.ref} {...aria}>
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}

/** A switch with its label and description beside it, as a settings row. */
export function SwitchField<T extends FieldValues>({
  name,
  label,
  description,
  className,
}: Base<T>) {
  const { control } = useFormContext<T>();
  const { field } = useController({ name, control });
  const id = useId();
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <div className="grid gap-1">
        <Label htmlFor={id}>{label}</Label>
        {description && (
          <p id={`${id}-desc`} className="text-[13px] text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      <Switch
        id={id}
        checked={!!field.value}
        onCheckedChange={field.onChange}
        aria-describedby={description ? `${id}-desc` : undefined}
      />
    </div>
  );
}

// ------------------------------------------------------------------ MultiSelect
export interface Option {
  value: string;
  label: string;
}

/** Controlled multi-select. An empty selection means "all" when `allLabel` is given. */
export function MultiSelect({
  options,
  value,
  onChange,
  placeholder = 'Select…',
  allLabel,
  searchPlaceholder = 'Search…',
  emptyText = 'Nothing found.',
  id,
  ...aria
}: {
  options: Option[];
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  allLabel?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const [open, setOpen] = useState(false);
  const toggle = (v: string) =>
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          {...aria}
          className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 py-1.5 text-left text-sm shadow-xs aria-invalid:border-danger"
        >
          <span className="flex min-w-0 flex-1 flex-wrap gap-1">
            {value.length === 0 ? (
              <span className="text-muted-foreground">{allLabel ?? placeholder}</span>
            ) : (
              value.map((v) => (
                <span
                  key={v}
                  className="inline-flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5 font-mono text-xs"
                >
                  {labelOf(v)}
                  <span
                    role="button"
                    tabIndex={-1}
                    aria-label={`Remove ${labelOf(v)}`}
                    className="rounded-sm text-muted-foreground hover:text-foreground"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(v);
                    }}
                  >
                    <X className="size-3" aria-hidden />
                  </span>
                </span>
              ))
            )}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Options"
        className="w-[var(--radix-popover-trigger-width)] min-w-64 p-0"
      >
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => {
                const on = value.includes(o.value);
                return (
                  <CommandItem key={o.value} value={o.label} onSelect={() => toggle(o.value)}>
                    <span
                      className={cn(
                        'flex size-4 items-center justify-center rounded-sm border',
                        on ? 'border-brand bg-brand text-brand-foreground' : 'border-input',
                      )}
                    >
                      {on && <Check className="size-3 !text-current" strokeWidth={3} aria-hidden />}
                    </span>
                    <span className="font-mono text-[13px]">{o.label}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
        {value.length > 0 && (
          <div className="border-t p-1">
            <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange([])}>
              {allLabel ? `Clear (${allLabel.toLowerCase()})` : 'Clear selection'}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function MultiSelectField<T extends FieldValues>({
  options,
  allLabel,
  ...base
}: Base<T> & { options: Option[]; allLabel?: string }) {
  return (
    <FormField {...base}>
      {({ field, id, aria }) => (
        <MultiSelect
          id={id}
          options={options}
          allLabel={allLabel}
          value={field.value ?? []}
          onChange={field.onChange}
          {...aria}
        />
      )}
    </FormField>
  );
}

// ------------------------------------------------------------------ Key-value (headers) editor
export interface KeyValue {
  key: string;
  value: string;
}

export function KeyValueEditor({
  value,
  onChange,
  max = 20,
  keyPlaceholder = 'Header name',
  valuePlaceholder = 'Value',
  addLabel = 'Add header',
  label = 'Headers',
}: {
  value: KeyValue[];
  onChange: (v: KeyValue[]) => void;
  max?: number;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  addLabel?: string;
  label?: string;
}) {
  const set = (i: number, patch: Partial<KeyValue>) =>
    onChange(value.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  return (
    <div className="space-y-2" role="group" aria-label={label}>
      {value.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            aria-label={`${keyPlaceholder} ${i + 1}`}
            placeholder={keyPlaceholder}
            value={row.key}
            className="font-mono text-[13px]"
            onChange={(e) => set(i, { key: e.target.value })}
          />
          <Input
            aria-label={`${valuePlaceholder} ${i + 1}`}
            placeholder={valuePlaceholder}
            value={row.value}
            className="font-mono text-[13px]"
            onChange={(e) => set(i, { value: e.target.value })}
          />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove ${keyPlaceholder.toLowerCase()} ${i + 1}`}
            onClick={() => onChange(value.filter((_, idx) => idx !== i))}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      ))}
      {value.length < max && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => onChange([...value, { key: '', value: '' }])}
        >
          <Plus aria-hidden /> {addLabel}
        </Button>
      )}
    </div>
  );
}

export function KeyValueField<T extends FieldValues>(
  props: Base<T> & { keyPlaceholder?: string; addLabel?: string },
) {
  const { keyPlaceholder, addLabel, ...base } = props;
  return (
    <FormField {...base}>
      {({ field }) => (
        <KeyValueEditor
          label={base.label}
          value={field.value ?? []}
          onChange={field.onChange}
          keyPlaceholder={keyPlaceholder}
          addLabel={addLabel}
        />
      )}
    </FormField>
  );
}

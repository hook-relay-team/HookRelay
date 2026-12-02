import { Check, ChevronRight, Copy, Eye, EyeOff, RotateCw } from '@/components/icons';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/misc';
import { Tooltip } from '@/components/ui/overlays';
import { cn } from '@/lib/cn';
import type { CodeLanguage } from '@/lib/highlight';
import { truncateMiddle } from '@/lib/format';

// ------------------------------------------------------------------ CopyButton
export function CopyButton({
  value,
  label = 'Copy',
  className,
  size = 'icon-sm',
}: {
  /** String, or a function when the value is expensive/async to produce. */
  value: string | (() => string | Promise<string>);
  label?: string;
  className?: string;
  size?: 'icon' | 'icon-sm';
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <Tooltip content={copied ? 'Copied' : label}>
      <Button
        variant="ghost"
        size={size}
        className={className}
        aria-label={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(
              typeof value === 'function' ? await value() : value,
            );
            setCopied(true);
          } catch {
            toast.error('Could not copy to the clipboard');
          }
        }}
      >
        {copied ? <Check className="text-success" aria-hidden /> : <Copy aria-hidden />}
        <span className="sr-only" role="status">
          {copied ? 'Copied to clipboard' : ''}
        </span>
      </Button>
    </Tooltip>
  );
}

// ------------------------------------------------------------------ IdBadge
export function IdBadge({
  id,
  prefix,
  truncate = true,
  className,
}: {
  id: string;
  prefix?: string;
  truncate?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-md bg-muted py-0.5 pr-0.5 pl-2 font-mono text-xs',
        className,
      )}
    >
      <span className="truncate" title={id}>
        {prefix}
        {truncate ? truncateMiddle(id, 5) : id}
      </span>
      <CopyButton value={id} label="Copy ID" className="size-6" />
    </span>
  );
}

// ------------------------------------------------------------------ SecretField
export interface SecretFieldProps {
  /** The secret if already known. */
  value?: string;
  /** Loads the secret on first reveal/copy (e.g. GET .../secret), so lists never hold secrets. */
  onReveal?: () => Promise<string>;
  /** Shows a Rotate button; the caller owns the confirmation. */
  onRotate?: () => void;
  rotating?: boolean;
  label: string;
  className?: string;
}

export function SecretField({
  value,
  onReveal,
  onRotate,
  rotating,
  label,
  className,
}: SecretFieldProps) {
  const [secret, setSecret] = useState(value);
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);

  // A rotated secret arrives as a new `value`; hide it again so it is never shown by surprise.
  const [seenValue, setSeenValue] = useState(value);
  if (value !== seenValue) {
    setSeenValue(value);
    setSecret(value);
    setVisible(false);
  }

  const load = async () => {
    if (secret !== undefined) return secret;
    if (!onReveal) return '';
    setLoading(true);
    try {
      const s = await onReveal();
      setSecret(s);
      return s;
    } catch {
      toast.error('Could not load the secret');
      return '';
    } finally {
      setLoading(false);
    }
  };

  const masked = '•'.repeat(32);
  return (
    <div
      className={cn('flex items-center gap-1 rounded-md border bg-card py-1 pr-1 pl-3', className)}
    >
      <code
        className="min-w-0 flex-1 truncate font-mono text-[13px]"
        aria-label={visible ? `${label} (visible)` : `${label} (hidden)`}
      >
        {visible && secret ? secret : masked}
      </code>
      <Tooltip content={visible ? 'Hide' : 'Reveal'}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={visible ? `Hide ${label}` : `Reveal ${label}`}
          aria-pressed={visible}
          loading={loading}
          onClick={async () => {
            if (visible) return setVisible(false);
            if (await load()) setVisible(true);
          }}
        >
          {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </Button>
      </Tooltip>
      <CopyButton value={load} label={`Copy ${label}`} />
      {onRotate && (
        <Tooltip content="Rotate">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Rotate ${label}`}
            onClick={onRotate}
            loading={rotating}
          >
            <RotateCw aria-hidden />
          </Button>
        </Tooltip>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ CodeBlock
export interface CodeTab {
  id: string;
  label: string;
  language: CodeLanguage;
  code: string;
}

/** Syntax-highlighted code with optional language tabs and a copy button. */
export function CodeBlock({
  tabs,
  code,
  language = 'text',
  className,
}: {
  tabs?: CodeTab[];
  code?: string;
  language?: CodeLanguage;
  className?: string;
}) {
  const all: CodeTab[] = tabs ?? [{ id: 'code', label: language, language, code: code ?? '' }];
  const [active, setActive] = useState(all[0]?.id);
  const tab = all.find((t) => t.id === active) ?? all[0];
  const [html, setHtml] = useState<{ key: string; html: string } | null>(null);
  const key = tab ? `${tab.language}:${tab.code}` : '';

  useEffect(() => {
    if (!tab || tab.language === 'text') return;
    let cancelled = false;
    import('@/lib/highlight')
      .then((m) => m.highlight(tab.code, tab.language))
      .then((h) => !cancelled && setHtml({ key, html: h }))
      .catch(() => undefined); // plain text fallback stays visible
    return () => {
      cancelled = true;
    };
  }, [tab, key]);

  if (!tab) return null;
  return (
    <div className={cn('overflow-hidden rounded-lg border bg-muted/40', className)}>
      <div className="flex items-center justify-between gap-2 border-b bg-muted/60 px-2 py-1.5">
        {all.length > 1 ? (
          <Tabs value={tab.id} onValueChange={setActive}>
            <TabsList className="h-8 bg-transparent p-0">
              {all.map((t) => (
                <TabsTrigger key={t.id} value={t.id} className="h-7">
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        ) : (
          <span className="px-2 font-mono text-xs text-muted-foreground">{tab.label}</span>
        )}
        <CopyButton value={tab.code} label="Copy code" />
      </div>
      {html?.key === key ? (
        <div
          tabIndex={0}
          className="overflow-x-auto p-4 text-[13px] leading-relaxed [&_pre]:!bg-transparent [&_pre]:font-mono"
          // Shiki escapes the source; this HTML is generated from our own highlighter, not user markup.
          dangerouslySetInnerHTML={{ __html: html.html }}
        />
      ) : (
        <pre tabIndex={0} className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed">
          {tab.code}
        </pre>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ JsonViewer
type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

function Primitive({ value }: { value: string | number | boolean | null }) {
  if (value === null) return <span className="text-muted-foreground">null</span>;
  if (typeof value === 'string')
    return <span className="break-all text-success">&quot;{value}&quot;</span>;
  if (typeof value === 'number') return <span className="text-brand-ink">{value}</span>;
  return <span className="text-warning">{String(value)}</span>;
}

function Node({
  name,
  value,
  depth,
  open,
}: {
  name?: string;
  value: Json;
  depth: number;
  open: number;
}) {
  const isObj = typeof value === 'object' && value !== null;
  const [expanded, setExpanded] = useState(depth < open);
  const label = name !== undefined && <span className="text-foreground">{name}: </span>;

  if (!isObj) {
    return (
      <div className="pl-5">
        {label}
        <Primitive value={value} />
      </div>
    );
  }
  const entries: [string, Json][] = Array.isArray(value)
    ? value.map((v, i) => [String(i), v])
    : Object.entries(value);
  const [openB, closeB] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  return (
    <div className={depth === 0 ? '' : 'pl-5'}>
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        className="-ml-5 inline-flex items-center gap-0.5 rounded-sm hover:bg-accent"
      >
        <ChevronRight
          className={cn('size-4 text-muted-foreground', expanded && 'rotate-90')}
          aria-hidden
        />
        {label}
        <span className="text-muted-foreground">
          {openB}
          {!expanded && ` ${entries.length} ${entries.length === 1 ? 'item' : 'items'} ${closeB}`}
        </span>
      </button>
      {expanded && (
        <>
          {entries.map(([k, v]) => (
            <Node
              key={k}
              name={Array.isArray(value) ? undefined : k}
              value={v}
              depth={depth + 1}
              open={open}
            />
          ))}
          <div className="text-muted-foreground">{closeB}</div>
        </>
      )}
    </div>
  );
}

export function JsonViewer({
  data,
  defaultExpandDepth = 2,
  maxHeight = 360,
  className,
  label = 'JSON viewer',
}: {
  data: unknown;
  /** Accessible name of the region. Make it unique when several viewers share a page. */
  label?: string;
  defaultExpandDepth?: number;
  maxHeight?: number;
  className?: string;
}) {
  // Parse strings that are JSON so a stored request body renders as a tree.
  let value = data as Json;
  if (typeof data === 'string') {
    try {
      value = JSON.parse(data) as Json;
    } catch {
      /* not JSON: shown as a string */
    }
  }
  return (
    <div className={cn('relative rounded-lg border bg-muted/40', className)}>
      <div className="absolute top-1 right-1">
        <CopyButton value={() => JSON.stringify(value, null, 2)} label="Copy JSON" />
      </div>
      <div
        className="overflow-auto p-3 pr-10 font-mono text-[13px] leading-6"
        style={{ maxHeight }}
        role="region"
        tabIndex={0}
        aria-label={label}
      >
        <Node value={value} depth={0} open={defaultExpandDepth} />
      </div>
    </div>
  );
}

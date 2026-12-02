import { Tooltip } from '@/components/ui/overlays';
import { cn } from '@/lib/cn';
import { formatDateTime, relativeTime } from '@/lib/format';

/** "3 minutes ago", with the exact time on hover (and as the title for touch/screen readers). */
export function RelativeTime({
  value,
  className,
  empty = '–',
}: {
  value: string | null | undefined;
  className?: string;
  empty?: string;
}) {
  if (!value) return <span className="text-muted-foreground">{empty}</span>;
  const exact = formatDateTime(value);
  return (
    <Tooltip content={exact}>
      <time
        dateTime={value}
        title={exact}
        className={cn('whitespace-nowrap tabular-nums', className)}
      >
        {relativeTime(value)}
      </time>
    </Tooltip>
  );
}

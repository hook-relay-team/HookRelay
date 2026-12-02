import { cn } from '@/lib/cn';

/** The HookRelay mark. It is the favicon artwork (without its background), used as a mask so the colour follows `currentColor`. */
export function LogoMark({ className = 'size-5' }: { className?: string }) {
  const mask = 'url(/logo-mark.svg) center / contain no-repeat';
  return (
    <span
      aria-hidden
      className={cn('inline-block bg-current', className)}
      style={{ mask, WebkitMask: mask }}
    />
  );
}

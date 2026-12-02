import { cn } from '@/lib/cn';

/**
 * Abstract decoration for the marketing pages: blobs, rings, arcs, dots and tiles in one hue.
 * Purely visual (aria-hidden, no pointer events); the drift is transform-only and stops under
 * prefers-reduced-motion via the global rule.
 */
const base = 'pointer-events-none absolute';

function Blob({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={cn(base, className)} aria-hidden>
      <path
        fill="currentColor"
        d="M47.3 -57.4C60.7 -46.6 70.5 -30.4 73.4 -12.6C76.3 5.2 72.3 24.6 61.6 38.8C50.9 53 33.5 62 14.9 66.3C-3.7 70.6 -23.5 70.2 -39.4 61.4C-55.3 52.6 -67.3 35.4 -71.1 16.5C-74.9 -2.4 -70.5 -23 -59.5 -37.8C-48.5 -52.6 -30.9 -61.6 -13.1 -64.1C4.7 -66.6 33.9 -68.2 47.3 -57.4Z"
        transform="translate(100 100)"
      />
    </svg>
  );
}

function Ring({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={cn(base, className)} aria-hidden fill="none">
      <circle cx="50" cy="50" r="46" stroke="currentColor" strokeWidth="2" />
      <circle cx="50" cy="50" r="30" stroke="currentColor" strokeWidth="2" strokeDasharray="3 7" />
    </svg>
  );
}

function Arc({ className }: { className?: string }) {
  return (
    <svg viewBox="-8 -8 136 72" className={cn(base, className)} aria-hidden fill="none">
      <path
        d="M4 56a56 56 0 0 1 112 0"
        stroke="currentColor"
        strokeWidth="10"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Dots({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 80" className={cn(base, className)} aria-hidden>
      {Array.from({ length: 16 }, (_, i) => (
        <circle
          key={i}
          cx={10 + (i % 4) * 20}
          cy={10 + Math.floor(i / 4) * 20}
          r="2.6"
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

function Tile({ className }: { className?: string }) {
  return <div className={cn(base, 'rounded-3xl', className)} aria-hidden />;
}

/** Behind the hero: a big blob and ring either side, with a few small accents. */
export function HeroShapes() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <Blob className="animate-drift -top-44 -left-56 size-[380px] text-brand/25 sm:-left-48" />
      <Ring className="animate-drift-slow top-60 -right-36 size-64 text-brand/40 sm:-right-24" />
      <Arc className="animate-drift top-[27rem] left-[3%] hidden w-36 text-brand/35 xl:block" />
      <Dots className="animate-drift-slow top-[30rem] right-[5%] hidden w-24 text-brand/50 xl:block" />
      <Tile className="animate-drift top-[25rem] right-[27%] hidden size-12 rotate-12 bg-brand/25 xl:block" />
      <Tile className="animate-drift-slow top-[22rem] left-[22%] hidden size-8 -rotate-12 rounded-xl border-2 border-brand/50 xl:block" />
    </div>
  );
}

/** For a section's corner: pick the side and a shape mix. */
export function SectionShapes({ side = 'right' }: { side?: 'left' | 'right' }) {
  const right = side === 'right';
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <Blob
        className={cn(
          'animate-drift-slow top-1/4 size-[380px] text-brand/20',
          right ? '-right-40' : '-left-40',
        )}
      />
      <Ring
        className={cn(
          'animate-drift bottom-10 size-40 text-brand/35',
          right ? 'right-[8%]' : 'left-[8%]',
        )}
      />
      <Dots
        className={cn(
          'animate-drift-slow top-16 hidden w-20 text-brand/45 md:block',
          right ? 'left-[6%]' : 'right-[6%]',
        )}
      />
    </div>
  );
}

/** Inside a filled panel (the closing call to action): translucent shapes in the panel's text colour. */
export function PanelShapes() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <Blob className="animate-drift-slow -top-28 -right-20 size-[420px] text-brand-foreground/10" />
      <Ring className="animate-drift -bottom-16 -left-10 size-64 text-brand-foreground/25" />
      <Arc className="animate-drift top-8 left-[3%] hidden w-36 text-brand-foreground/15 lg:block" />
      <Dots className="animate-drift-slow right-[16%] bottom-10 hidden w-20 text-brand-foreground/30 lg:block" />
      <Tile className="animate-drift bottom-16 left-[30%] hidden size-10 rotate-12 bg-brand-foreground/10 lg:block" />
    </div>
  );
}

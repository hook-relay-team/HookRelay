import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { HeroShapes, PanelShapes, SectionShapes } from './Shapes';
import { Button, CodeBlock, useTheme } from '@/components';
import { useSession } from '@/features/auth/api';
import { sendTabs } from '@/features/docs/snippets';
import { cn } from '@/lib/cn';

// Screenshots of the real app (light and dark), captured at 1440 px wide, 1.5x. See `npm run screens`.
const SHOTS = {
  dashboard: { w: 2160, h: 1350 },
  deliveries: { w: 2160, h: 1350 },
  delivery: { w: 2160, h: 1725 },
  endpoint: { w: 2160, h: 1500 },
} as const;

const wrap = 'mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8';

/*
 * Motion rules for this page: only `transform` and `opacity` are animated (compositor-only),
 * entrances ease out, nothing that loops runs while off-screen, and MotionConfig below turns the
 * movement off for visitors who ask their OS for reduced motion.
 */

/** Fades and lifts its children in the first time they scroll into view. */
function Reveal({
  children,
  delay = 0,
  y = 28,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.6, ease: 'easeOut', delay }}
    >
      {children}
    </motion.div>
  );
}

/** A number that counts up from zero when it scrolls into view. Screen readers get the final value. */
function CountUp({ value, suffix = '' }: { value: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const reduce = useReducedMotion();
  useEffect(() => {
    const node = ref.current;
    if (!inView || reduce || !node) return;
    const controls = animate(0, value, {
      duration: 1.2,
      ease: 'easeOut',
      onUpdate: (v) => {
        node.textContent = String(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [inView, reduce, value]);
  return (
    <>
      <span className="sr-only">
        {value}
        {suffix}
      </span>
      <span aria-hidden>
        <span ref={ref}>{reduce ? value : 0}</span>
        {suffix}
      </span>
    </>
  );
}

/** A product screenshot in a plain window frame; shows the variant that matches the theme. */
function Shot({
  name,
  alt,
  priority,
  className,
}: {
  name: keyof typeof SHOTS;
  alt: string;
  priority?: boolean;
  className?: string;
}) {
  const { resolved } = useTheme();
  const { w, h } = SHOTS[name];
  return (
    <figure
      className={cn(
        'overflow-hidden rounded-xl border border-border/50 bg-card shadow-pop transition-transform duration-200 ease-out hover:-translate-y-1',
        className,
      )}
    >
      <div
        className="flex h-9 items-center gap-1.5 border-b border-border/40 bg-muted/60 px-3.5"
        aria-hidden
      >
        <span className="size-2.5 rounded-full bg-brand/40" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
      </div>
      <img
        key={resolved} // swap, don't reuse, when the theme changes
        src={`/screens/${name}-${resolved}.webp`}
        width={w}
        height={h}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        className="block h-auto w-full select-none"
      />
    </figure>
  );
}

/** The hero screenshot starts tilted back and settles flat as you scroll to it. */
function Tilt({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.3'] });
  const scale = useTransform(scrollYProgress, [0, 1], [0.92, 1]);
  const rotateX = useTransform(scrollYProgress, [0, 1], [12, 0]);
  const y = useTransform(scrollYProgress, [0, 1], [48, 0]);
  return (
    <div ref={ref} style={{ perspective: 1600 }}>
      <motion.div style={reduce ? undefined : { scale, rotateX, y, transformOrigin: '50% 0%' }}>
        {children}
      </motion.div>
    </div>
  );
}

const FEED = [
  { type: 'invoice.paid', to: 'billing', ok: true, detail: '200 · 112 ms' },
  { type: 'customer.created', to: 'crm', ok: false, detail: '503 · retry in 5 s' },
  { type: 'order.shipped', to: 'analytics', ok: true, detail: '200 · 87 ms' },
  { type: 'invoice.payment_failed', to: 'billing', ok: true, detail: '200 · 64 ms' },
  { type: 'subscription.canceled', to: 'crm', ok: true, detail: '200 · 143 ms' },
  { type: 'customer.created', to: 'analytics', ok: true, detail: '200 · 95 ms' },
] as const;

/**
 * A small, decorative panel of deliveries arriving. It loops, so it only runs while it is on screen
 * and is static under reduced motion. Hidden from assistive tech: it illustrates, it carries no data.
 */
function LiveFeed({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const reduce = useReducedMotion();
  const [tick, setTick] = useState(3);
  useEffect(() => {
    if (!visible || reduce) return;
    const t = setInterval(() => setTick((n) => n + 1), 2400);
    return () => clearInterval(t);
  }, [visible, reduce]);

  const rows = [0, 1, 2].map((i) => ({ ...FEED[(tick - i) % FEED.length]!, id: tick - i }));
  return (
    <div
      ref={ref}
      aria-hidden
      className={cn('w-72 overflow-hidden rounded-xl border bg-card p-3.5 shadow-pop', className)}
    >
      <p className="mb-2.5 flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <span className="size-1.5 rounded-full bg-success" /> Live deliveries
      </p>
      <ul className="space-y-1.5">
        <AnimatePresence initial={false} mode="popLayout">
          {rows.map((r) => (
            <motion.li
              key={r.id}
              layout
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              // A quick fade, so the leaving row is gone before the others slide into its place.
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="rounded-lg bg-muted/60 px-3 py-2"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-mono text-xs font-medium">{r.type}</span>
                <span className={cn('text-xs font-medium', r.ok ? 'text-success' : 'text-warning')}>
                  {r.ok ? 'Delivered' : 'Retrying'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {r.to} · {r.detail}
              </p>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function SectionHead({
  eyebrow,
  title,
  children,
  center,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
  center?: boolean;
}) {
  return (
    <div className={cn('max-w-2xl space-y-4', center && 'mx-auto text-center')}>
      <p className="text-sm font-semibold text-brand-ink">
        <span aria-hidden className="mr-2.5 inline-block h-0.5 w-6 bg-brand align-middle" />
        {eyebrow}
      </p>
      <h2 className="text-3xl leading-tight font-semibold text-balance sm:text-4xl">{title}</h2>
      {children && <p className="text-lg text-pretty text-muted-foreground">{children}</p>}
    </div>
  );
}

/** Text on one side, screenshot on the other. */
function Feature({
  eyebrow,
  title,
  lead,
  points,
  link,
  shot,
  reverse,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  points: { title: string; body: string }[];
  link?: { to: string; label: string };
  shot: React.ReactNode;
  reverse?: boolean;
}) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-14">
      <Reveal className={cn('space-y-8 lg:col-span-5', reverse && 'lg:order-last')}>
        <SectionHead eyebrow={eyebrow} title={title}>
          {lead}
        </SectionHead>
        <dl className="space-y-5">
          {points.map((p) => (
            <div
              key={p.title}
              className="border-l-2 border-brand/20 pl-4 transition-colors duration-150 hover:border-brand/70"
            >
              <dt className="text-sm font-semibold">{p.title}</dt>
              <dd className="mt-1 text-sm text-pretty text-muted-foreground">{p.body}</dd>
            </div>
          ))}
        </dl>
        {link && (
          <Link
            to={link.to}
            className="inline-block text-sm font-semibold text-brand-ink underline-offset-4 hover:underline"
          >
            {link.label}
          </Link>
        )}
      </Reveal>
      <Reveal className="relative isolate lg:col-span-7" delay={0.12} y={40}>
        <div aria-hidden className="absolute -inset-8 -z-10 bg-glow opacity-60 sm:-inset-14" />
        {shot}
      </Reveal>
    </div>
  );
}

const FACTS = [
  { value: 8, suffix: '', label: 'delivery attempts, spread over about 27 hours' },
  { value: 5, suffix: ' min', label: 'replay-protection window on every signature' },
  { value: 24, suffix: ' h', label: 'both secrets accepted while you rotate' },
  { value: 256, suffix: ' KB', label: 'per event, acknowledged in one round trip' },
] as const;

const SCHEDULE = [
  ['1', 'Immediately'],
  ['2', '+5 sec'],
  ['3', '+5 min'],
  ['4', '+30 min'],
  ['5', '+2 hours'],
  ['6', '+5 hours'],
  ['7', '+10 hours'],
  ['8', '+10 hours'],
] as const;

const SAFETY = [
  {
    title: 'SSRF protection',
    body: 'DNS is resolved and pinned before every request. Private, loopback and metadata addresses are refused, and redirects are never followed.',
  },
  {
    title: 'Secrets encrypted at rest',
    body: 'Signing secrets are stored with AES-256-GCM. API keys are stored only as hashes and shown once, when you create them.',
  },
  {
    title: 'Isolated by project',
    body: 'Every query is scoped to the project that owns it. Another account’s IDs answer 404, never data.',
  },
  {
    title: 'Hardened by default',
    body: 'Rotating refresh tokens in httpOnly cookies, rate-limited sign-in, and a strict Content-Security-Policy on the dashboard.',
  },
] as const;

const EXTRAS = [
  {
    title: 'Idempotency keys',
    body: 'Retry your own calls safely: a repeated key returns the original event.',
  },
  {
    title: 'Event type catalog',
    body: 'Endpoints subscribe to exactly the events they need, or to all of them.',
  },
  {
    title: 'Per-endpoint limits',
    body: 'Rate and concurrency caps keep one slow receiver from starving the rest.',
  },
  {
    title: 'Custom headers',
    body: 'Add your own headers per endpoint, with credentials redacted from the logs.',
  },
  {
    title: 'Test events',
    body: 'Send a sample to an endpoint and see the result before real traffic arrives.',
  },
  { title: 'Command palette', body: 'Jump anywhere or create anything from the keyboard with ⌘K.' },
  {
    title: 'Light and dark',
    body: 'Both themes are first-class, and follow your system by default.',
  },
  {
    title: 'Documented API',
    body: 'Every route is in the OpenAPI reference, with a Swagger UI to try it.',
  },
] as const;

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 22 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, ease: 'easeOut' as const, delay },
});

export function LandingPage() {
  const { data: user } = useSession();
  const { hash } = useLocation();
  // The header's section links navigate to /#section; scroll there (also when arriving from /docs).
  useEffect(() => {
    if (!hash) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  }, [hash]);
  // Signed-in visitors see the same page, with the way back into the app.
  const cta = user
    ? { to: '/app', label: 'Open dashboard' }
    : { to: '/signup', label: 'Get started free' };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative overflow-x-clip">
        {/* Atmosphere: soft single-hue glows that fade out, so sections never meet at a hard line. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[1100px] bg-hero-glow"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-[1500px] -right-64 -z-10 size-[760px] bg-glow opacity-40"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-[3400px] -left-64 -z-10 size-[760px] bg-glow opacity-30"
        />

        {/* ------------------------------------------------------------ hero */}
        <section className="relative">
          <HeroShapes />
          <div className={cn(wrap, 'pt-16 text-center sm:pt-24')}>
            <motion.p
              {...rise(0)}
              className="mx-auto inline-flex items-center gap-2 rounded-full border border-brand/15 bg-brand-soft/80 px-3.5 py-1 text-sm font-medium text-brand-ink backdrop-blur-sm"
            >
              <span className="size-1.5 rounded-full bg-brand" aria-hidden /> Webhook delivery,
              handled
            </motion.p>
            <motion.h1
              {...rise(0.08)}
              className="mx-auto mt-6 max-w-4xl text-4xl leading-[1.05] font-semibold text-balance sm:text-6xl"
            >
              Webhooks that <span className="text-brand-ink">actually arrive.</span>
            </motion.h1>
            <motion.p
              {...rise(0.16)}
              className="mx-auto mt-6 max-w-2xl text-lg text-pretty text-muted-foreground sm:text-xl"
            >
              Send one API call. HookRelay signs it, delivers it to every endpoint that cares,
              retries what fails, and shows you exactly what happened.
            </motion.p>
            <motion.div {...rise(0.24)} className="mt-9 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg" variant="brand">
                <Link to={cta.to}>{cta.label}</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/docs">Read the docs</Link>
              </Button>
            </motion.div>
            <motion.p {...rise(0.3)} className="mt-4 text-sm text-muted-foreground">
              Create a project, add an endpoint, send your first event in minutes.
            </motion.p>
          </div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, ease: 'easeOut', delay: 0.35 }}
            className={cn(wrap, 'mt-14 pb-16 sm:mt-20 sm:pb-24')}
          >
            {/* The screenshot floats on a glow and a dot grid that both fade out toward the edges. */}
            <div className="relative">
              <div
                aria-hidden
                className="pointer-events-none absolute -inset-x-8 -inset-y-12 sm:-inset-x-20"
              >
                <div className="absolute inset-0 bg-glow opacity-80" />
                <svg
                  width="100%"
                  height="100%"
                  className="absolute inset-0 text-brand/50 [mask-image:radial-gradient(closest-side,#000,transparent)]"
                >
                  <defs>
                    <pattern id="hero-dots" width="22" height="22" patternUnits="userSpaceOnUse">
                      <circle cx="2" cy="2" r="1.3" fill="currentColor" />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#hero-dots)" />
                </svg>
              </div>
              <div className="relative sm:px-4 lg:px-8">
                <Tilt>
                  <Shot
                    name="dashboard"
                    priority
                    alt="The HookRelay dashboard: events, deliveries, success rate and latency for the last 24 hours, with charts and a list of what needs attention."
                  />
                </Tilt>
              </div>
              <LiveFeed className="absolute -bottom-8 -left-2 hidden xl:block" />
            </div>
          </motion.div>
        </section>

        {/* ------------------------------------------------------------ facts */}
        <section aria-label="At a glance">
          <dl className={cn(wrap, 'grid grid-cols-2 gap-x-6 gap-y-8 py-14 lg:grid-cols-4')}>
            {FACTS.map((f, i) => (
              <Reveal key={f.label} delay={i * 0.08} y={18}>
                <dd className="text-5xl font-semibold tabular-nums text-brand-ink">
                  <CountUp value={f.value} suffix={f.suffix} />
                </dd>
                <dt className="mt-2 text-sm text-pretty text-muted-foreground">{f.label}</dt>
              </Reveal>
            ))}
          </dl>
        </section>

        {/* ------------------------------------------------------------ product tour */}
        <section id="product" aria-label="Product tour" className="scroll-mt-24">
          <div className={cn(wrap, 'space-y-24 py-20 sm:space-y-32 sm:py-28')}>
            <Feature
              eyebrow="Delivery logs"
              title="Every attempt, on the record."
              lead="When a customer says they never got it, you don’t guess. Open the delivery and see exactly what we sent and what came back."
              points={[
                {
                  title: 'The request, as sent',
                  body: 'Headers, signature and body for every attempt, with credentials in custom headers redacted.',
                },
                {
                  title: 'The response, as received',
                  body: 'Status, headers and the first 10 KB of the body, plus how long it took.',
                },
                {
                  title: 'Failures with a reason',
                  body: 'Timeouts, DNS errors, TLS problems and refused connections are named, not hidden behind a generic 500.',
                },
              ]}
              link={{ to: '/docs#retry-policy', label: 'How retries work' }}
              shot={
                <Shot
                  name="delivery"
                  alt="A dead delivery with eight attempts listed as a timeline. The last attempt is expanded, showing the request headers and JSON body that were sent."
                />
              }
            />

            <Feature
              reverse
              eyebrow="Endpoint health"
              title="Know before your customers do."
              lead="Success rate, latency and recent attempts for every endpoint, so a degrading receiver shows up on your dashboard first."
              points={[
                {
                  title: 'Health at a glance',
                  body: 'Success rate and p95 latency over the last 24 hours, with the current failure streak.',
                },
                {
                  title: 'It protects itself',
                  body: 'An endpoint that keeps failing is switched off automatically, with the reason on the page, and its waiting deliveries are kept for replay.',
                },
                {
                  title: 'Secrets without downtime',
                  body: 'Rotate a signing secret and both old and new are accepted for 24 hours, so you never drop an event.',
                },
              ]}
              shot={
                <Shot
                  name="endpoint"
                  alt="An endpoint page showing success rate, latency, health, its subscribed event types, and a list of the most recent delivery attempts."
                />
              }
            />

            <Feature
              eyebrow="Replay"
              title="Find it. Fix it. Replay it."
              lead="Filter every delivery by status, endpoint, event type and date. Fixed the bug? Replay one delivery, or everything that failed."
              points={[
                {
                  title: 'Search by event ID',
                  body: 'Paste the ID from a support ticket and land on the exact delivery.',
                },
                {
                  title: 'Bulk replay',
                  body: 'Replay all failed or dead deliveries matching your filters, each with a fresh retry budget.',
                },
                {
                  title: 'Resend anywhere',
                  body: 'Send an existing event to a different endpoint as a new delivery.',
                },
              ]}
              link={{ to: '/docs#statuses', label: 'Delivery statuses explained' }}
              shot={
                <Shot
                  name="deliveries"
                  alt="The deliveries log with filters for status, endpoint, event type and date, listing deliveries that succeeded, are retrying or are pending."
                />
              }
            />
          </div>
        </section>

        {/* ------------------------------------------------------------ retries */}
        <section
          id="retries"
          aria-labelledby="retries-heading"
          className="relative scroll-mt-24 bg-wash"
        >
          <SectionShapes side="left" />
          <div className={cn(wrap, 'py-20 sm:py-28')}>
            <Reveal>
              <SectionHead
                eyebrow="Retries"
                title="Retries that give your receiver time to recover."
              >
                Exponential backoff with jitter, so a recovering service isn’t hit by every retry at
                once. A <code className="font-mono text-base text-foreground">Retry-After</code>{' '}
                header is always honoured.
              </SectionHead>
            </Reveal>
            <h3 id="retries-heading" className="sr-only">
              Default retry schedule
            </h3>
            <ol
              aria-labelledby="retries-heading"
              className="relative mt-14 grid grid-cols-2 gap-y-10 sm:grid-cols-4 lg:grid-cols-8"
            >
              {/* On wide screens one accent line draws itself across the schedule. */}
              <motion.div
                aria-hidden
                className="absolute top-0 left-0 hidden h-0.5 w-full origin-left bg-brand lg:block"
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, margin: '-100px' }}
                transition={{ duration: 1.6, ease: 'easeOut' }}
              />
              {SCHEDULE.map(([n, when], i) => (
                <li key={n} className="relative border-t-2 border-brand/20 pt-5 pr-3">
                  <motion.span
                    aria-hidden
                    className="absolute -top-[7px] left-0 size-3 rounded-full bg-brand"
                    initial={{ scale: 0 }}
                    whileInView={{ scale: 1 }}
                    viewport={{ once: true, margin: '-100px' }}
                    transition={{ duration: 0.3, ease: 'easeOut', delay: 0.15 + i * 0.17 }}
                  />
                  <p className="text-sm text-muted-foreground">Attempt {n}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{when}</p>
                </li>
              ))}
            </ol>
            <Reveal delay={0.1}>
              <p className="mt-12 max-w-2xl text-pretty text-muted-foreground">
                After the last attempt the delivery is marked{' '}
                <strong className="font-semibold text-foreground">dead</strong> and waits for you to
                replay it. Lower the maximum per project if you want failures sooner; schedule,
                jitter and limits are all in the{' '}
                <Link
                  to="/docs#retry-policy"
                  className="text-foreground underline underline-offset-4"
                >
                  retry policy
                </Link>
                .
              </p>
            </Reveal>
          </div>
        </section>

        {/* ------------------------------------------------------------ developers */}
        <section
          id="developers"
          aria-labelledby="developers-heading"
          className="relative scroll-mt-24"
        >
          <SectionShapes side="right" />
          <div className={cn(wrap, 'py-20 sm:py-28')}>
            <Reveal className="max-w-2xl space-y-4">
              <p className="text-sm font-semibold text-brand-ink">
                <span aria-hidden className="mr-2.5 inline-block h-0.5 w-6 bg-brand align-middle" />
                For developers
              </p>
              <h2
                id="developers-heading"
                className="text-3xl leading-tight font-semibold text-balance sm:text-4xl"
              >
                One call to send. Twelve lines to verify.
              </h2>
              <p className="text-lg text-pretty text-muted-foreground">
                Events go in over a plain HTTPS API. Deliveries come out signed in the open Standard
                Webhooks format, so verifying them takes a few lines in any language.
              </p>
            </Reveal>
            <div className="mt-12 grid gap-8 lg:grid-cols-2">
              <Reveal className="min-w-0 space-y-3">
                <h3 className="text-sm font-semibold">Send an event</h3>
                <CodeBlock tabs={sendTabs('https://your-hookrelay-host')} />
              </Reveal>
              <Reveal className="min-w-0 space-y-3" delay={0.12}>
                <h3 className="text-sm font-semibold">What your endpoint receives</h3>
                <CodeBlock
                  language="text"
                  code={`POST /webhooks HTTP/1.1
content-type: application/json
webhook-id: msg_6b0b26258924f86dc387a4e5
webhook-timestamp: 1768472645
webhook-signature: v1,K5oZfzN95Z9UVu1EsfQmfVNd9wA=

{
  "id": "6b0b26258924f86dc387a4e3",
  "type": "invoice.paid",
  "timestamp": "2026-01-15T10:24:05.113Z",
  "data": { "invoiceId": "inv_1042", "amount": 4900 }
}`}
                />
                <p className="text-sm text-pretty text-muted-foreground">
                  Check the signature, reject anything older than five minutes, compare in constant
                  time. Copy-ready Node.js, Python and Go are in the{' '}
                  <Link
                    to="/docs#verifying-signatures"
                    className="text-foreground underline underline-offset-4"
                  >
                    verification guide
                  </Link>
                  .
                </p>
              </Reveal>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------ security (inset panel) */}
        <section
          id="security"
          aria-labelledby="security-heading"
          className="scroll-mt-24 px-4 py-8 sm:px-6 lg:px-8"
        >
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-panel px-6 py-16 text-background shadow-pop sm:px-12 sm:py-20 dark:text-foreground">
            <div
              aria-hidden
              className="pointer-events-none absolute -top-40 -right-32 size-[520px] bg-glow opacity-60"
            />
            <Reveal className="relative max-w-2xl space-y-4">
              <p className="text-sm font-semibold text-background/70 dark:text-muted-foreground">
                <span aria-hidden className="mr-2.5 inline-block h-0.5 w-6 bg-brand align-middle" />
                Security
              </p>
              <h2
                id="security-heading"
                className="text-3xl leading-tight font-semibold text-balance sm:text-4xl"
              >
                Safe by default, because you’re letting us call your customers’ servers.
              </h2>
            </Reveal>
            <dl className="relative mt-14 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {SAFETY.map((s, i) => (
                <Reveal
                  key={s.title}
                  delay={i * 0.09}
                  y={20}
                  className="border-t border-background/20 pt-5 dark:border-border"
                >
                  <dt className="font-semibold">{s.title}</dt>
                  <dd className="mt-2 text-sm text-pretty text-background/75 dark:text-muted-foreground">
                    {s.body}
                  </dd>
                </Reveal>
              ))}
            </dl>
          </div>
        </section>

        {/* ------------------------------------------------------------ everything else */}
        <section aria-labelledby="extras" className="relative">
          <SectionShapes side="left" />
          <div className={cn(wrap, 'py-20 sm:py-28')}>
            <Reveal>
              <SectionHead
                eyebrow="And the rest"
                title="The details you’d otherwise build yourself."
                center
              />
            </Reveal>
            <h3 id="extras" className="sr-only">
              More features
            </h3>
            <ul aria-labelledby="extras" className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {EXTRAS.map((e, i) => (
                <motion.li
                  key={e.title}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.5, ease: 'easeOut', delay: (i % 4) * 0.07 }}
                  className="space-y-2 rounded-2xl border border-border/40 bg-card/60 p-6 backdrop-blur-sm transition-colors duration-150 hover:border-brand/20 hover:bg-brand-soft/70"
                >
                  <p className="text-sm font-semibold">{e.title}</p>
                  <p className="text-sm text-pretty text-muted-foreground">{e.body}</p>
                </motion.li>
              ))}
            </ul>
          </div>
        </section>

        {/* ------------------------------------------------------------ call to action (inset gradient panel) */}
        <section aria-labelledby="cta" className="px-4 pt-8 pb-20 sm:px-6 sm:pb-28 lg:px-8">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-cta text-brand-foreground shadow-pop">
            <PanelShapes />
            <Reveal className="relative px-6 py-16 text-center sm:px-12 sm:py-24">
              <h2
                id="cta"
                className="mx-auto max-w-2xl text-3xl leading-tight font-semibold text-balance sm:text-5xl"
              >
                Stop wondering whether your webhooks arrived.
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-lg text-pretty text-brand-foreground">
                Create a project, point an endpoint at your app, and send an event. You’ll see the
                delivery land in your logs.
              </p>
              <div className="mt-9 flex flex-wrap justify-center gap-3">
                <Button
                  asChild
                  size="lg"
                  className="bg-brand-foreground text-brand hover:bg-brand-foreground/90"
                >
                  <Link to={user ? '/app' : '/signup'}>
                    {user ? 'Open dashboard' : 'Create your account'}
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-brand-foreground/40 bg-transparent text-brand-foreground hover:bg-brand-foreground/10"
                >
                  <Link to="/docs#getting-started">Read the quickstart</Link>
                </Button>
              </div>
            </Reveal>
          </div>
        </section>
      </div>
    </MotionConfig>
  );
}

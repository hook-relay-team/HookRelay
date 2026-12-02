import { Menu } from '@/components/icons';
import { LogoMark } from '@/components/layout/LogoMark';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ThemeToggle,
} from '@/components';
import { useSession } from '@/features/auth/api';
import { API_URL } from '@/lib/api';
import { cn } from '@/lib/cn';

export function Logo() {
  return (
    <Link
      to="/"
      className="flex items-center gap-2 rounded-full font-semibold"
      aria-label="HookRelay home"
    >
      <span className="flex size-7 items-center justify-center rounded-lg bg-brand text-brand-foreground">
        <LogoMark />
      </span>
      HookRelay
    </Link>
  );
}

/** Sections of the homepage the header can jump to (ids match the sections in LandingPage). */
const SECTIONS = [
  ['product', 'Product'],
  ['retries', 'Retries'],
  ['developers', 'Developers'],
  ['security', 'Security'],
] as const;
const SECTION_IDS: readonly string[] = SECTIONS.map(([id]) => id);
const NO_IDS: readonly string[] = [];

/** Which of the given sections is crossing the middle of the viewport right now. */
function useScrollSpy(ids: readonly string[]) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!ids.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: '-35% 0px -60% 0px' },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [ids]);
  return active;
}

const pill = 'rounded-md px-3 py-1.5 text-sm transition-colors duration-150';
const idle = 'text-muted-foreground hover:bg-accent/70 hover:text-foreground';

/**
 * Floating header for the marketing and docs pages. It responds to scrolling:
 *  - at the top it is transparent, so the page's own background shows through;
 *  - once you scroll, a frosted pill fades in behind it;
 *  - scrolling down tucks it away, scrolling up brings it back;
 *  - a thin line at the very top tracks how far through the page you are;
 *  - on the homepage the link for the section you are reading is highlighted.
 * Only opacity and transform are animated. Reduced motion keeps it always visible.
 */
export function PublicLayout({ children }: { children?: React.ReactNode }) {
  const { data: user, isLoading } = useSession();
  const { pathname } = useLocation();
  const onHome = pathname === '/';
  const reduce = useReducedMotion();

  const { scrollY, scrollYProgress } = useScroll();
  const glass = useTransform(scrollY, [0, 80], [0, 1]);
  const [hidden, setHidden] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useMotionValueEvent(scrollY, 'change', (y) => {
    const previous = scrollY.getPrevious() ?? y;
    if (Math.abs(y - previous) >= 4) {
      // Only state that actually changes triggers a render, so scrolling stays cheap.
      const next = reduce || menuOpen ? false : y > previous && y > 240;
      if (next !== hidden) setHidden(next);
    }
    const past = y > 320;
    if (past !== pastHero) setPastHero(past);
  });
  const spy = useScrollSpy(onHome ? SECTION_IDS : NO_IDS);
  const current = pastHero ? spy : null;

  const links = (
    <>
      {onHome &&
        SECTIONS.map(([id, label]) => (
          <Link
            key={id}
            to={{ pathname: '/', hash: id }}
            aria-current={current === id ? 'location' : undefined}
            className={cn(
              pill,
              'hidden lg:inline-block',
              current === id ? 'bg-brand-soft font-medium text-brand-ink' : idle,
            )}
          >
            {label}
          </Link>
        ))}
      <Link
        to="/docs"
        aria-current={pathname === '/docs' ? 'page' : undefined}
        className={cn(
          pill,
          'hidden sm:inline-block',
          pathname === '/docs' ? 'bg-brand-soft font-medium text-brand-ink' : idle,
        )}
      >
        Docs
      </Link>
      <a
        href={`${API_URL}/api/docs`}
        className={cn(pill, 'hidden sm:inline-block', idle)}
        target="_blank"
        rel="noreferrer"
      >
        API reference<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow-pop"
      >
        Skip to content
      </a>

      <motion.div
        aria-hidden
        style={{ scaleX: scrollYProgress }}
        className="pointer-events-none fixed inset-x-0 top-0 z-40 h-0.5 origin-left bg-brand"
      />

      <motion.header
        animate={{ y: hidden ? '-130%' : 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="fixed inset-x-0 top-0 z-30 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6"
      >
        <div className="relative mx-auto flex h-14 max-w-6xl items-center gap-1 px-3 sm:px-4">
          {/* The frosted pill: invisible at the top of the page, fades in as you scroll. */}
          <motion.div
            aria-hidden
            style={{ opacity: glass }}
            className="absolute inset-0 rounded-xl border border-border/50 bg-background/70 shadow-pop backdrop-blur-xl"
          />
          <div className="relative flex w-full items-center gap-1">
            <Logo />
            <nav aria-label="Primary" className="ml-3 flex items-center gap-0.5">
              {links}
            </nav>
            <div className="ml-auto flex items-center gap-1.5">
              <ThemeToggle />
              {isLoading ? null : user ? (
                <Button asChild size="sm" variant="brand">
                  <Link to="/app">Open dashboard</Link>
                </Button>
              ) : (
                <>
                  <Button asChild size="sm" variant="ghost" className="hidden sm:inline-flex">
                    <Link to="/login">Sign in</Link>
                  </Button>
                  <Button asChild size="sm" variant="brand">
                    <Link to="/signup">Get started</Link>
                  </Button>
                </>
              )}
              {/* Small screens: everything the inline links do, in a menu. */}
              <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="sm:hidden" aria-label="Menu">
                    <Menu aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-52">
                  {onHome &&
                    SECTIONS.map(([id, label]) => (
                      <DropdownMenuItem key={id} asChild>
                        <Link to={{ pathname: '/', hash: id }}>{label}</Link>
                      </DropdownMenuItem>
                    ))}
                  {onHome && <DropdownMenuSeparator />}
                  <DropdownMenuItem asChild>
                    <Link to="/docs">Docs</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <a href={`${API_URL}/api/docs`} target="_blank" rel="noreferrer">
                      API reference<span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </DropdownMenuItem>
                  {!isLoading && !user && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link to="/login">Sign in</Link>
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </motion.header>

      {/* The header floats over the page; the homepage lets its hero run underneath, other pages get room. */}
      <main
        id="content"
        tabIndex={-1}
        className={cn('flex-1 outline-none', !onHome && 'pt-[4.75rem]')}
      >
        {children ?? <Outlet />}
      </main>

      <footer className="border-t border-border/40">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-muted-foreground sm:px-6 lg:px-8">
          <Logo />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link to="/docs" className="hover:text-foreground">
              Documentation
            </Link>
            <a
              href={`${API_URL}/api/docs`}
              className="hover:text-foreground"
              target="_blank"
              rel="noreferrer"
            >
              API reference<span className="sr-only"> (opens in a new tab)</span>
            </a>
            <a href="mailto:robin@lekkerei.de" className="hover:text-foreground">
              Contact
            </a>
            <a
              href="https://github.com/hook-relay-team/HookRelay"
              className="hover:text-foreground"
              target="_blank"
              rel="noreferrer"
            >
              GitHub<span className="sr-only"> (opens in a new tab)</span>
            </a>
            {user ? (
              <Link to="/app" className="hover:text-foreground">
                Dashboard
              </Link>
            ) : (
              <Link to="/login" className="hover:text-foreground">
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </footer>
    </div>
  );
}

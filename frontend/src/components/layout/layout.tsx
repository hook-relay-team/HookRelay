import { ChevronRight, Menu, PanelLeftClose, PanelLeftOpen } from '@/components/icons';
import { LogoMark } from './LogoMark';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Link, NavLink } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog, SheetContent, Tooltip } from '@/components/ui/overlays';
import { cn } from '@/lib/cn';
import { useUi } from '@/stores/ui';

// ------------------------------------------------------------------ Container / Section / PageHeader
export function Container({
  size = 'default',
  className,
  ...props
}: React.ComponentProps<'div'> & { size?: 'narrow' | 'default' | 'wide' }) {
  const max = { narrow: 'max-w-3xl', default: 'max-w-6xl', wide: 'max-w-7xl' }[size];
  return <div className={cn('mx-auto w-full px-4 sm:px-6 lg:px-8', max, className)} {...props} />;
}

export function PageHeader({
  title,
  description,
  actions,
  back,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { to: string; label: string };
  className?: string;
}) {
  return (
    <header className={cn('mb-6 flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="min-w-0 space-y-1">
        {back && (
          <Link
            to={back.to}
            className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronRight className="size-3.5 rotate-180" aria-hidden /> {back.label}
          </Link>
        )}
        <h1 className="truncate text-xl font-semibold sm:text-2xl">{title}</h1>
        {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
  className,
  id,
}: {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={title ? headingId : undefined}
      className={cn('space-y-4', className)}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            {title && (
              <h2 id={headingId} className="text-base font-semibold">
                {title}
              </h2>
            )}
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

// ------------------------------------------------------------------ Sidebar
export interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  /** Opens in a new tab (e.g. the API docs). */
  external?: boolean;
}

const linkBase =
  'group flex h-9 items-center gap-3 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground';

export function Sidebar({
  items,
  header,
  footer,
  collapsed = false,
  onToggleCollapse,
  onNavigate,
  className,
}: {
  items: NavItem[];
  header?: React.ReactNode;
  footer?: React.ReactNode;
  collapsed?: boolean;
  /** Omit on mobile, where the sidebar can't collapse. */
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  className?: string;
}) {
  return (
    <div className={cn('flex h-full flex-col', className)}>
      <div
        className={cn(
          'flex h-14 items-center gap-2 border-b px-3',
          collapsed && 'justify-center px-2',
        )}
      >
        <Link
          to="/"
          className="flex items-center gap-2 rounded-md"
          aria-label="HookRelay home"
          onClick={onNavigate}
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand text-brand-foreground">
            <LogoMark />
          </span>
          {!collapsed && <span className="text-[15px] font-semibold">HookRelay</span>}
        </Link>
      </div>

      {header && <div className={cn('border-b p-2', collapsed && 'p-1.5')}>{header}</div>}

      <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {items.map((item) => {
          const Icon = item.icon;
          const content = (
            <>
              <Icon className="size-4 shrink-0" aria-hidden />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </>
          );
          const link = item.external ? (
            <a
              key={item.to}
              href={item.to}
              target="_blank"
              rel="noreferrer"
              className={cn(linkBase, collapsed && 'justify-center px-0')}
              aria-label={collapsed ? `${item.label} (opens in a new tab)` : undefined}
            >
              {content}
              {!collapsed && <span className="sr-only">(opens in a new tab)</span>}
            </a>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              aria-label={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  linkBase,
                  collapsed && 'justify-center px-0',
                  isActive && 'bg-accent font-medium text-foreground',
                )
              }
            >
              {content}
            </NavLink>
          );
          return collapsed ? (
            // A wrapper element, not asChild: Radix's Slot would stringify NavLink's function className.
            <Tooltip key={item.to} content={item.label} side="right" delayDuration={100}>
              <span className="block">{link}</span>
            </Tooltip>
          ) : (
            link
          );
        })}
      </nav>

      <div className="space-y-1 border-t p-2">
        {footer}
        {onToggleCollapse && (
          <Button
            variant="ghost"
            size={collapsed ? 'icon' : 'sm'}
            className={cn(!collapsed && 'w-full justify-start text-muted-foreground')}
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
            {!collapsed && 'Collapse'}
          </Button>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ TopBar
export interface Crumb {
  label: string;
  to?: string;
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li
              key={`${c.label}-${i}`}
              className={cn('flex min-w-0 items-center gap-1.5', !last && 'max-sm:hidden')}
            >
              {i > 0 && (
                <ChevronRight
                  className="size-3.5 shrink-0 text-muted-foreground max-sm:hidden"
                  aria-hidden
                />
              )}
              {c.to && !last ? (
                <Link to={c.to} className="truncate text-muted-foreground hover:text-foreground">
                  {c.label}
                </Link>
              ) : (
                <span
                  className={cn('truncate', last && 'font-medium')}
                  aria-current={last ? 'page' : undefined}
                >
                  {c.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function TopBar({ crumbs, children }: { crumbs: Crumb[]; children?: React.ReactNode }) {
  const setMobileNav = useUi((s) => s.setMobileNav);
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-sm sm:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        aria-label="Open navigation"
        onClick={() => setMobileNav(true)}
      >
        <Menu aria-hidden />
      </Button>
      <div className="min-w-0 flex-1">
        <Breadcrumbs items={crumbs} />
      </div>
      <div className="flex items-center gap-1">{children}</div>
    </header>
  );
}

// ------------------------------------------------------------------ AppShell
/**
 * Page frame: sidebar on desktop (collapsible), sheet on mobile, top bar and a scrolling main area.
 * Pass the sidebar as a function so the mobile copy can render without the collapse control.
 */
export function AppShell({
  sidebar,
  topBar,
  children,
}: {
  sidebar: (ctx: { collapsed: boolean; mobile: boolean; close: () => void }) => React.ReactNode;
  topBar: React.ReactNode;
  children: React.ReactNode;
}) {
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const mobileOpen = useUi((s) => s.mobileNavOpen);
  const setMobileNav = useUi((s) => s.setMobileNav);
  const close = () => setMobileNav(false);

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow-pop"
      >
        Skip to content
      </a>
      <aside
        className={cn('hidden shrink-0 border-r bg-card lg:block', collapsed ? 'w-16' : 'w-64')}
        aria-label="Sidebar"
      >
        {sidebar({ collapsed, mobile: false, close })}
      </aside>
      <Dialog open={mobileOpen} onOpenChange={setMobileNav}>
        <SheetContent aria-describedby={undefined}>
          <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
          {sidebar({ collapsed: false, mobile: true, close })}
        </SheetContent>
      </Dialog>
      <div className="flex min-w-0 flex-1 flex-col">
        {topBar}
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)] outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

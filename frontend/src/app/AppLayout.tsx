import { House, LogOut, Search, UserRound } from 'lucide-react';
import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useMatches, useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  AppShell,
  Banner,
  Button,
  Container,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ErrorState,
  Kbd,
  PageSkeleton,
  Sidebar,
  ThemeToggle,
  TopBar,
  type Crumb,
} from '@/components';
import { useLogout, useResendVerification, useSession } from '@/features/auth/api';
import { ProjectSwitcher } from '@/features/projects/components';
import { useProjects } from '@/features/projects/api';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useUi } from '@/stores/ui';
import { CommandPalette, usePaletteHotkey } from './CommandPalette';
import { createCommands, navItems } from './nav';

/** Sends signed-out visitors to /login and remembers where they were headed. */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { data: user, isLoading } = useSession();
  const location = useLocation();
  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl p-8">
        <PageSkeleton />
      </div>
    );
  }
  if (!user) {
    const next = location.pathname + location.search;
    return (
      <Navigate to={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`} replace />
    );
  }
  return children;
}

function UserMenu({ collapsed, projectId }: { collapsed: boolean; projectId: string }) {
  const { data: user } = useSession();
  const logout = useLogout();
  const navigate = useNavigate();
  if (!user) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${user.name}`}
          className={cn(
            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent',
            collapsed && 'justify-center px-0',
          )}
        >
          <span
            aria-hidden
            data-letter={user.name.charAt(0)}
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-ink uppercase after:content-[attr(data-letter)]"
          />
          {!collapsed && <span className="min-w-0 flex-1 truncate">{user.name}</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-56">
        <DropdownMenuLabel>
          <span className="block truncate text-sm font-medium text-foreground">{user.name}</span>
          <span className="block truncate">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void navigate('/')}>
          <House aria-hidden /> Home page
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate(`/p/${projectId}/account`)}>
          <UserRound aria-hidden /> Account settings
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => logout.mutate(undefined, { onSettled: () => void navigate('/login') })}
        >
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function VerifyEmailBanner() {
  const { data: user } = useSession();
  const resend = useResendVerification();
  if (!user || user.emailVerified) return null;
  return (
    <Banner
      tone="warning"
      title="Verify your email"
      className="mb-6"
      action={
        <Button
          size="sm"
          variant="outline"
          loading={resend.isPending}
          onClick={() =>
            resend.mutate(undefined, {
              onSuccess: () => toast.success('Verification email sent'),
              onError: (e) => toast.error(errorMessage(e)),
            })
          }
        >
          Resend email
        </Button>
      }
    >
      We sent a link to {user.email}. Verifying keeps your account recoverable.
    </Banner>
  );
}

interface RouteHandle {
  crumb?: string;
}

export function AppLayout() {
  const matches = useMatches();
  const navigate = useNavigate();
  const projectId = matches.find((m) => m.params.projectId)?.params.projectId ?? '';
  const { data: projects, isLoading, isError, error, refetch } = useProjects();
  const setLastProject = useUi((s) => s.setLastProject);
  const setPalette = useUi((s) => s.setPalette);
  usePaletteHotkey();

  const project = projects?.find((p) => p.id === projectId);
  useEffect(() => {
    if (project) setLastProject(project.id);
  }, [project, setLastProject]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl p-8">
        <PageSkeleton />
      </div>
    );
  }
  if (isError)
    return (
      <ErrorState
        error={error}
        onRetry={() => void refetch()}
        title="Could not load your projects"
        className="min-h-dvh"
      />
    );
  if (!project) return <Navigate to="/app" replace />;

  const nav = navItems(project.id);
  const crumbs: Crumb[] = [
    { label: project.name, to: `/p/${project.id}` },
    ...matches.flatMap((m) => {
      const crumb = (m.handle as RouteHandle | undefined)?.crumb;
      return crumb ? [{ label: crumb, to: m.pathname }] : [];
    }),
  ];

  return (
    <>
      <AppShell
        sidebar={({ collapsed, mobile, close }) => (
          <Sidebar
            items={nav}
            collapsed={collapsed}
            onNavigate={mobile ? close : undefined}
            onToggleCollapse={mobile ? undefined : useUi.getState().toggleSidebar}
            header={
              <ProjectSwitcher
                currentId={project.id}
                collapsed={collapsed}
                onNavigate={mobile ? close : undefined}
              />
            }
            footer={<UserMenu collapsed={collapsed} projectId={project.id} />}
          />
        )}
        topBar={
          <TopBar crumbs={crumbs}>
            <Button
              variant="outline"
              size="sm"
              className="hidden gap-2 text-muted-foreground sm:inline-flex"
              onClick={() => setPalette(true)}
            >
              <Search aria-hidden /> Search <Kbd>⌘K</Kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="sm:hidden"
              aria-label="Open command palette"
              onClick={() => setPalette(true)}
            >
              <Search aria-hidden />
            </Button>
            <ThemeToggle />
          </TopBar>
        }
      >
        <Container className="py-6 sm:py-8">
          <VerifyEmailBanner />
          <Outlet />
        </Container>
      </AppShell>
      <CommandPalette
        projectId={project.id}
        nav={nav}
        extra={createCommands(project.id, (to) => void navigate(to))}
      />
    </>
  );
}

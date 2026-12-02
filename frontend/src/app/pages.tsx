import { zodResolver } from '@hookform/resolvers/zod';
import { FolderPlus } from '@/components/icons';
import { useForm } from 'react-hook-form';
import { Link, Navigate, isRouteErrorResponse, useNavigate, useRouteError } from 'react-router';
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  Form,
  FormError,
  InputField,
  PageSkeleton,
  ThemeToggle,
} from '@/components';
import { useSession } from '@/features/auth/api';
import { RequireAuth } from './AppLayout';
import { LandingPage } from '@/features/public/LandingPage';
import { PublicLayout } from '@/features/public/PublicLayout';
import { useCreateProject, useProjects } from '@/features/projects/api';
import { projectNameSchema, type ProjectNameValues } from '@/features/projects/schemas';
import { errorMessage } from '@/lib/api';
import { useUi } from '@/stores/ui';

/** "/": the homepage, for everyone. Signed-in users get an "Open dashboard" button instead of "Sign in". */
export function HomeRoute() {
  return (
    <PublicLayout>
      <LandingPage />
    </PublicLayout>
  );
}

/** "/app": the way into the dashboard. Sends you to your last used project (or onboarding). */
export function AppEntry() {
  return (
    <RequireAuth>
      <PickProject />
    </RequireAuth>
  );
}

function PickProject() {
  const { data: projects, isLoading, isError, error, refetch } = useProjects();
  const last = useUi((s) => s.lastProjectId);
  if (isLoading)
    return (
      <div className="mx-auto max-w-5xl p-8">
        <PageSkeleton />
      </div>
    );
  if (isError)
    return <ErrorState error={error} onRetry={() => void refetch()} className="min-h-dvh" />;
  if (!projects?.length) return <FirstProject />;
  const target = projects.find((p) => p.id === last) ?? projects[0];
  return <Navigate to={`/p/${target?.id}`} replace />;
}

/** Onboarding for a brand-new account: create the first project. */
function FirstProject() {
  const { data: user } = useSession();
  const navigate = useNavigate();
  const create = useCreateProject();
  const form = useForm<ProjectNameValues>({
    resolver: zodResolver(projectNameSchema),
    defaultValues: { name: '' },
  });
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex justify-end p-4 sm:p-6">
        <ThemeToggle />
      </div>
      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-md space-y-6">
          <EmptyState
            icon={FolderPlus}
            title={`Welcome${user ? `, ${user.name.split(' ')[0]}` : ''}`}
            description="Create your first project to get API keys, add endpoints and start sending events."
            className="py-0"
          />
          <Card>
            <CardContent>
              <Form
                form={form}
                onSubmit={(values) =>
                  create.mutate(values, {
                    onSuccess: (p) => void navigate(`/p/${p.id}`, { replace: true }),
                    onError: (err) => form.setError('root.server', { message: errorMessage(err) }),
                  })
                }
              >
                <InputField<ProjectNameValues>
                  name="name"
                  label="Project name"
                  placeholder="Acme production"
                  required
                />
                <FormError message={form.formState.errors.root?.server?.message} />
                <Button type="submit" className="w-full" loading={create.isPending}>
                  Create project
                </Button>
              </Form>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}

export function NotFoundPage({ inShell }: { inShell?: boolean }) {
  return (
    <div
      className={
        inShell
          ? 'flex flex-col items-center justify-center py-16'
          : 'flex min-h-dvh flex-col items-center justify-center'
      }
    >
      <EmptyState
        title="Page not found"
        description="The page you are looking for does not exist or was moved."
        action={
          <Button asChild>
            <Link to={inShell ? '..' : '/'} relative={inShell ? 'route' : undefined}>
              {inShell ? 'Back to the dashboard' : 'Go home'}
            </Link>
          </Button>
        }
      />
    </div>
  );
}

export function RouteError() {
  const err = useRouteError();
  if (isRouteErrorResponse(err) && err.status === 404) return <NotFoundPage />;
  return (
    <ErrorState
      className="min-h-dvh"
      title="Something went wrong"
      error={err instanceof Error ? err : 'An unexpected error occurred.'}
      onRetry={() => window.location.reload()}
    />
  );
}

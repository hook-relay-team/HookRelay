import { zodResolver } from '@hookform/resolvers/zod';
import { LogoMark } from '@/components/layout/LogoMark';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, Outlet, useNavigate, useSearchParams } from 'react-router';
import { Banner, Button, Form, FormError, InputField, ThemeToggle } from '@/components';
import { errorMessage, fieldErrors } from '@/lib/api';
import {
  useForgotPassword,
  useLogin,
  useResetPassword,
  useSession,
  useSignup,
  useVerifyEmail,
} from './api';
import {
  forgotSchema,
  loginSchema,
  resetSchema,
  signupSchema,
  type ForgotValues,
  type LoginValues,
  type ResetValues,
  type SignupValues,
} from './schemas';

/** Where to go after signing in: ?next=/some/path, but only same-site paths. */
function useNext() {
  const [params] = useSearchParams();
  const next = params.get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/app';
}

export function AuthLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex justify-between p-4 sm:p-6">
        <Link to="/" className="flex items-center gap-2 font-semibold" aria-label="HookRelay home">
          <span className="flex size-7 items-center justify-center rounded-md bg-brand text-brand-foreground">
            <LogoMark />
          </span>
          HookRelay
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-8 pb-16 sm:items-center sm:pt-0">
        <div className="w-full max-w-sm">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
      {footer && <p className="text-center text-sm text-muted-foreground">{footer}</p>}
    </div>
  );
}

/** Redirects signed-in users away from the auth pages. */
function useRedirectIfSignedIn() {
  const { data: user, isLoading } = useSession();
  return { loading: isLoading, signedIn: !!user };
}

export function LoginPage() {
  const next = useNext();
  const navigate = useNavigate();
  const login = useLogin();
  const { signedIn } = useRedirectIfSignedIn();
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  if (signedIn && !login.isPending) return <Navigate to={next} replace />;

  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to manage your webhooks."
      footer={
        <>
          New to HookRelay?{' '}
          <Link to="/signup" className="font-medium text-foreground underline underline-offset-4">
            Create an account
          </Link>
        </>
      }
    >
      <Form
        form={form}
        onSubmit={(values) =>
          login.mutate(values, {
            onSuccess: () => void navigate(next, { replace: true }),
            onError: (err) => form.setError('root.server', { message: errorMessage(err) }),
          })
        }
      >
        <InputField<LoginValues> name="email" label="Email" type="email" autoComplete="email" />
        <InputField<LoginValues>
          name="password"
          label="Password"
          type="password"
          autoComplete="current-password"
        />
        <div className="-mt-1 text-right text-sm">
          <Link to="/forgot-password" className="text-muted-foreground hover:text-foreground">
            Forgot password?
          </Link>
        </div>
        <FormError message={form.formState.errors.root?.server?.message} />
        <Button type="submit" className="w-full" loading={login.isPending}>
          Sign in
        </Button>
      </Form>
    </AuthCard>
  );
}

export function SignupPage() {
  const next = useNext();
  const navigate = useNavigate();
  const signup = useSignup();
  const { signedIn } = useRedirectIfSignedIn();
  const form = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: '', email: '', password: '' },
  });
  if (signedIn && !signup.isPending) return <Navigate to={next} replace />;

  return (
    <AuthCard
      title="Create your account"
      description="Start delivering webhooks reliably in minutes."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4">
            Sign in
          </Link>
        </>
      }
    >
      <Form
        form={form}
        onSubmit={(values) =>
          signup.mutate(values, {
            onSuccess: () => void navigate(next, { replace: true }),
            onError: (err) => {
              const issues = fieldErrors(err);
              for (const i of issues) {
                if (i.path in values)
                  form.setError(i.path as keyof SignupValues, { message: i.message });
              }
              if (!issues.length) form.setError('root.server', { message: errorMessage(err) });
            },
          })
        }
      >
        <InputField<SignupValues> name="name" label="Name" autoComplete="name" />
        <InputField<SignupValues> name="email" label="Email" type="email" autoComplete="email" />
        <InputField<SignupValues>
          name="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          description="At least 8 characters."
        />
        <FormError message={form.formState.errors.root?.server?.message} />
        <Button type="submit" className="w-full" loading={signup.isPending}>
          Create account
        </Button>
      </Form>
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const forgot = useForgotPassword();
  const form = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  });

  return (
    <AuthCard
      title="Reset your password"
      description="We'll email you a link to choose a new one."
      footer={
        <Link to="/login" className="font-medium text-foreground underline underline-offset-4">
          Back to sign in
        </Link>
      }
    >
      {forgot.isSuccess ? (
        <Banner tone="success" title="Check your inbox">
          If an account exists for that email, a reset link is on its way. It expires in 1 hour.
        </Banner>
      ) : (
        <Form
          form={form}
          onSubmit={(values) =>
            forgot.mutate(values, {
              onError: (err) => form.setError('root.server', { message: errorMessage(err) }),
            })
          }
        >
          <InputField<ForgotValues> name="email" label="Email" type="email" autoComplete="email" />
          <FormError message={form.formState.errors.root?.server?.message} />
          <Button type="submit" className="w-full" loading={forgot.isPending}>
            Send reset link
          </Button>
        </Form>
      )}
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const reset = useResetPassword();
  const form = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: '', confirm: '' },
  });

  if (!token) {
    return (
      <AuthCard title="Link not valid">
        <Banner tone="danger" title="This reset link is missing its token">
          Request a new link and try again.
        </Banner>
        <Button asChild className="w-full">
          <Link to="/forgot-password">Request a new link</Link>
        </Button>
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title="Choose a new password"
      description="You'll be signed out of all other devices."
    >
      <Form
        form={form}
        onSubmit={({ password }) =>
          reset.mutate(
            { token, password },
            {
              onSuccess: () => void navigate('/login', { replace: true }),
              onError: (err) => form.setError('root.server', { message: errorMessage(err) }),
            },
          )
        }
      >
        <InputField<ResetValues>
          name="password"
          label="New password"
          type="password"
          autoComplete="new-password"
        />
        <InputField<ResetValues>
          name="confirm"
          label="Confirm password"
          type="password"
          autoComplete="new-password"
        />
        <FormError message={form.formState.errors.root?.server?.message} />
        <Button type="submit" className="w-full" loading={reset.isPending}>
          Update password
        </Button>
      </Form>
    </AuthCard>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const verify = useVerifyEmail();
  const started = useRef(false);

  // Tokens are single-use, so guard against React StrictMode running this effect twice.
  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    verify.mutate({ token });
  }, [token, verify]);

  return (
    <AuthCard title="Email verification">
      {verify.isSuccess ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-success">
            <CheckCircle2 className="size-5" aria-hidden /> Your email is verified.
          </div>
          <Button asChild className="w-full">
            <Link to="/app">Continue</Link>
          </Button>
        </div>
      ) : verify.isError || !token ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-danger">
            <XCircle className="size-5" aria-hidden />
            {token ? errorMessage(verify.error) : 'This link is missing its token.'}
          </div>
          <p className="text-sm text-muted-foreground">
            Links expire after 48 hours and work once. Sign in to request a new one.
          </p>
          <Button asChild variant="outline" className="w-full">
            <Link to="/login">Go to sign in</Link>
          </Button>
        </div>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Verifying your email…
        </p>
      )}
    </AuthCard>
  );
}

import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppLayout, RequireAuth } from './AppLayout';
import { AppEntry, HomeRoute, NotFoundPage, RouteError } from './pages';
import {
  AuthLayout,
  ForgotPasswordPage,
  LoginPage,
  ResetPasswordPage,
  SignupPage,
  VerifyEmailPage,
} from '@/features/auth/pages';
import { PublicLayout } from '@/features/public/PublicLayout';

/** Route-level code splitting: each page loads when first visited. */
const page = <T extends Record<string, React.ComponentType>>(
  load: () => Promise<T>,
  name: keyof T,
) => ({
  lazy: async () => ({ Component: (await load())[name] }),
});

const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <HomeRoute /> },
      { path: '/app', element: <AppEntry /> },
      {
        element: <PublicLayout />,
        children: [
          { path: '/docs', ...page(() => import('@/features/public/DocsPage'), 'DocsPage') },
        ],
      },
      {
        element: <AuthLayout />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/signup', element: <SignupPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
          { path: '/reset-password', element: <ResetPasswordPage /> },
          { path: '/verify-email', element: <VerifyEmailPage /> },
        ],
      },
      {
        path: '/p/:projectId',
        element: (
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        ),
        children: [
          {
            index: true,
            handle: { crumb: 'Dashboard' },
            ...page(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage'),
          },
          {
            path: 'endpoints',
            handle: { crumb: 'Endpoints' },
            children: [
              { index: true, ...page(() => import('@/features/endpoints/pages'), 'EndpointsPage') },
              {
                path: ':endpointId',
                handle: { crumb: 'Details' },
                ...page(() => import('@/features/endpoints/pages'), 'EndpointDetailPage'),
              },
            ],
          },
          {
            path: 'event-types',
            handle: { crumb: 'Event types' },
            ...page(() => import('@/features/event-types/pages'), 'EventTypesPage'),
          },
          {
            path: 'events',
            handle: { crumb: 'Events' },
            children: [
              { index: true, ...page(() => import('@/features/events/pages'), 'EventsPage') },
              {
                path: ':eventId',
                handle: { crumb: 'Details' },
                ...page(() => import('@/features/events/pages'), 'EventDetailPage'),
              },
            ],
          },
          {
            path: 'deliveries',
            handle: { crumb: 'Deliveries' },
            children: [
              {
                index: true,
                ...page(() => import('@/features/deliveries/pages'), 'DeliveriesPage'),
              },
              {
                path: ':deliveryId',
                handle: { crumb: 'Details' },
                ...page(() => import('@/features/deliveries/pages'), 'DeliveryDetailPage'),
              },
            ],
          },
          {
            path: 'api-keys',
            handle: { crumb: 'API keys' },
            ...page(() => import('@/features/api-keys/pages'), 'ApiKeysPage'),
          },
          {
            path: 'settings',
            handle: { crumb: 'Settings' },
            ...page(() => import('@/features/settings/ProjectSettingsPage'), 'ProjectSettingsPage'),
          },
          {
            path: 'account',
            handle: { crumb: 'Account' },
            ...page(() => import('@/features/account/AccountPage'), 'AccountPage'),
          },
          { path: '*', element: <NotFoundPage inShell /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

// Dev-only component gallery for reviewing every component in both themes.
if (import.meta.env.DEV) {
  routes[0]?.children?.unshift({
    path: '/_components',
    lazy: async () => ({ Component: (await import('@/features/gallery/GalleryPage')).GalleryPage }),
  });
}

export const router = createBrowserRouter(routes);

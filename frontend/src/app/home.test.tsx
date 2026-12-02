import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, TooltipProvider } from '@/components';
import type { User } from '@/types';

let session: { data: User | null | undefined; isLoading: boolean };
vi.mock('@/features/auth/api', () => ({ useSession: () => session }));

const user: User = {
  id: 'u1',
  email: 'a@b.co',
  name: 'Ada',
  emailVerified: true,
  createdAt: '2026-01-01T00:00:00Z',
};

async function renderHome() {
  const { HomeRoute } = await import('./pages');
  return render(
    <ThemeProvider>
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <MemoryRouter>
            <HomeRoute />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

const hrefs = (name: string) =>
  screen.getAllByRole('link', { name }).map((a) => a.getAttribute('href'));

describe('homepage', () => {
  beforeEach(() => {
    session = { data: null, isLoading: false };
  });

  it('shows visitors the sign-up and sign-in calls to action', async () => {
    await renderHome();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Webhooks that actually arrive.',
    );
    expect(hrefs('Get started free')).toEqual(['/signup']);
    expect(hrefs('Sign in').every((h) => h === '/login')).toBe(true);
    expect(screen.queryByRole('link', { name: 'Open dashboard' })).not.toBeInTheDocument();
  });

  it('shows signed-in users the same page, with the way back into the app', async () => {
    session = { data: user, isLoading: false };
    await renderHome();
    // Not redirected away: the homepage itself is rendered.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Webhooks that actually arrive.',
    );
    // Every call to action now leads to the dashboard entry point.
    const open = hrefs('Open dashboard');
    expect(open.length).toBeGreaterThanOrEqual(3); // header, hero, closing band
    expect(open.every((h) => h === '/app')).toBe(true);
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Get started free' })).not.toBeInTheDocument();
  });

  it('does not flash "Sign in" while the session is still loading', async () => {
    session = { data: undefined, isLoading: true };
    await renderHome();
    const header = screen.getByRole('banner');
    // Neither "Sign in" nor "Open dashboard" in the header until we know who is looking...
    expect(header.querySelector('a[href="/login"]')).toBeNull();
    expect(header.querySelector('a[href="/app"]')).toBeNull();
    // ...while the page body falls back to the visitor's call to action.
    expect(hrefs('Get started free')).toEqual(['/signup']);
  });
});

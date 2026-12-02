import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpecCard } from './SpecCard';

const repo = {
  full_name: 'standard-webhooks/standard-webhooks',
  description: 'The Standard Webhooks specification',
  html_url: 'https://github.com/standard-webhooks/standard-webhooks',
  stargazers_count: 1234,
  forks_count: 56,
  open_issues_count: 7,
  pushed_at: '2026-01-15T10:00:00Z',
  license: { spdx_id: 'MIT' },
};
const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SpecCard />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('SpecCard (GitHub API)', () => {
  it('shows a loading state, then the live repository numbers', async () => {
    const fetchMock = vi.fn(() => json(repo));
    vi.stubGlobal('fetch', fetchMock);
    renderCard();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(await screen.findByText('1,234')).toBeInTheDocument();
    expect(screen.getByText('MIT')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /standard-webhooks\/standard-webhooks/ }),
    ).toHaveAttribute('href', repo.html_url);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.github.com/repos/standard-webhooks/standard-webhooks',
      expect.objectContaining({ headers: { Accept: 'application/vnd.github+json' } }),
    );
  });

  it('explains a rate limit and lets the visitor try again', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => json({}, 403))
      .mockImplementation(() => json(repo));
    vi.stubGlobal('fetch', fetchMock);
    renderCard();
    expect(await screen.findByRole('alert')).toHaveTextContent(/rate limit/i);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('1,234')).toBeInTheDocument();
  });

  it('shows an error when the network fails', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    renderCard();
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
  });
});

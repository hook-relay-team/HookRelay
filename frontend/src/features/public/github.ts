import { useQuery } from '@tanstack/react-query';

/** The open spec our signatures follow. Public data, no key needed. */
export const SPEC_REPO = 'standard-webhooks/standard-webhooks';

export interface GithubRepo {
  fullName: string;
  description: string | null;
  url: string;
  stars: number;
  forks: number;
  openIssues: number;
  pushedAt: string;
  license: string | null;
}

/** Third-party Web API: GitHub's public REST API, called straight from the browser with fetch. */
export async function fetchGithubRepo(repo: string, signal?: AbortSignal): Promise<GithubRepo> {
  const res = await fetch(`https://api.github.com/repos/${repo}`, {
    headers: { Accept: 'application/vnd.github+json' },
    signal,
  });
  if (!res.ok) {
    // 403 is GitHub's anonymous rate limit (60 requests an hour per IP).
    throw new Error(
      res.status === 403
        ? 'GitHub’s rate limit was reached. Try again in a while.'
        : `GitHub answered ${res.status}.`,
    );
  }
  const d = await res.json();
  return {
    fullName: d.full_name,
    description: d.description,
    url: d.html_url,
    stars: d.stargazers_count,
    forks: d.forks_count,
    openIssues: d.open_issues_count,
    pushedAt: d.pushed_at,
    license: d.license?.spdx_id ?? null,
  };
}

export const useGithubRepo = (repo = SPEC_REPO) =>
  useQuery({
    queryKey: ['github', 'repo', repo],
    queryFn: ({ signal }) => fetchGithubRepo(repo, signal),
    staleTime: 10 * 60_000, // stay well inside the anonymous rate limit
  });

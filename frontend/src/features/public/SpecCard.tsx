import { ErrorState, TextSkeleton } from '@/components';
import { formatDateTime } from '@/lib/format';
import { useGithubRepo } from './github';

/** Live numbers for the Standard Webhooks spec, fetched from the GitHub API (loading, success and error states). */
export function SpecCard() {
  const { data, error, isPending, refetch } = useGithubRepo();
  return (
    <aside aria-label="Standard Webhooks on GitHub" className="rounded-xl border bg-card p-5">
      <p className="text-sm font-medium">The spec behind these signatures, live from GitHub</p>
      {isPending ? (
        <TextSkeleton lines={2} className="mt-3" />
      ) : error ? (
        <ErrorState
          title="Couldn’t load GitHub data"
          error={error}
          onRetry={() => void refetch()}
          className="py-6"
        />
      ) : (
        <div className="mt-2 space-y-3">
          <p className="text-sm text-muted-foreground">
            <a
              href={data.url}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-foreground underline underline-offset-4"
            >
              {data.fullName}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            {data.description ? `: ${data.description}` : ''}
          </p>
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
            {[
              ['Stars', data.stars.toLocaleString('en')],
              ['Forks', data.forks.toLocaleString('en')],
              ['Open issues', data.openIssues.toLocaleString('en')],
              ['License', data.license ?? 'n/a'],
              ['Last push', formatDateTime(data.pushedAt)],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </aside>
  );
}

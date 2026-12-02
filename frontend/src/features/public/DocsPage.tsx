import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { Banner, CodeBlock, Table, TBody, TD, TH, THead, TR } from '@/components';
import { API_URL } from '@/lib/api';
import { sendTabs, verifyTabs } from '@/features/docs/snippets';
import { SpecCard } from './SpecCard';

const SECTIONS = [
  ['getting-started', 'Getting started'],
  ['sending-events', 'Sending events'],
  ['what-we-send', 'What your endpoint receives'],
  ['verifying-signatures', 'Verifying signatures'],
  ['replay-protection', 'Replay protection'],
  ['retry-policy', 'Retry policy'],
  ['statuses', 'Delivery statuses'],
  ['limits', 'Limits'],
] as const;

const SCHEDULE = [
  ['1', 'Immediately', 'The first attempt happens as soon as the event is accepted.'],
  ['2', 'About 5 seconds later', ''],
  ['3', 'About 5 minutes later', ''],
  ['4', 'About 30 minutes later', ''],
  ['5', 'About 2 hours later', ''],
  ['6', 'About 5 hours later', ''],
  ['7', 'About 10 hours later', ''],
  ['8', 'About 10 hours later', 'The last attempt with the default policy.'],
] as const;

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="scroll-mt-20 border-b pb-2 text-xl font-semibold">
      {children}
    </h2>
  );
}
const P = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[15px] leading-7 text-muted-foreground">{children}</p>
);
const C = ({ children }: { children: React.ReactNode }) => (
  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground">
    {children}
  </code>
);

export function DocsPage() {
  const { hash } = useLocation();
  // Router changes don't scroll to anchors by themselves.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[14rem_1fr] lg:px-8 lg:py-14">
      <nav aria-label="On this page" className="lg:sticky lg:top-20 lg:self-start">
        <p className="mb-3 text-xs font-medium text-muted-foreground uppercase">On this page</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 lg:block lg:space-y-1">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="block rounded-md py-1 text-sm text-muted-foreground hover:text-foreground"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <article className="min-w-0 max-w-3xl space-y-12">
        <header className="space-y-3">
          <h1 className="text-3xl font-semibold">Documentation</h1>
          <P>Everything you need to send events and receive them safely.</P>
        </header>

        <section className="space-y-4">
          <H2 id="getting-started">Getting started</H2>
          <ol className="list-decimal space-y-2 pl-5 text-[15px] leading-7 text-muted-foreground marker:text-foreground">
            <li>
              <strong className="text-foreground">Create a project.</strong> A project holds its own
              API keys, endpoints and logs.
            </li>
            <li>
              <strong className="text-foreground">Add an endpoint.</strong> Give us an HTTPS URL,
              and optionally the event types it should receive. Copy its signing secret.
            </li>
            <li>
              <strong className="text-foreground">Create an API key</strong> and send your first
              event (below). Use <em>Send test event</em> on the endpoint page to check your
              receiver without writing any sender code.
            </li>
          </ol>
        </section>

        <section className="space-y-4">
          <H2 id="sending-events">Sending events</H2>
          <P>
            <C>POST /api/v1/events</C> with <C>Authorization: Bearer hr_live_…</C>. The response is{' '}
            <C>202 Accepted</C> as soon as the event is stored; delivery happens in the background.
          </P>
          <CodeBlock tabs={sendTabs(window.location.origin + API_URL)} />
          <P>
            Body fields: <C>eventType</C> (letters, digits and <C>. _ : -</C>), <C>payload</C> (a
            JSON object) and an optional <C>idempotencyKey</C>. You can pass the key as an{' '}
            <C>Idempotency-Key</C> header instead.
          </P>
          <Banner tone="info" title="Idempotency">
            Sending the same idempotency key again returns the original event (status 200,{' '}
            <C>duplicate: true</C>) and does not deliver it twice. Keys are scoped to the project.
          </Banner>
          <P>
            The response includes the event <C>id</C> and how many endpoints it was fanned out to.
            Every route is documented in the interactive{' '}
            <a
              className="text-foreground underline underline-offset-4"
              href={`${API_URL}/api/docs`}
              target="_blank"
              rel="noreferrer"
            >
              API reference<span className="sr-only"> (opens in a new tab)</span>
            </a>
            .
          </P>
        </section>

        <section className="space-y-4">
          <H2 id="what-we-send">What your endpoint receives</H2>
          <P>
            A <C>POST</C> with a JSON body and three signature headers. Reply with any <C>2xx</C>{' '}
            status to acknowledge; anything else, or no answer within the endpoint&apos;s timeout
            (15 seconds by default), counts as a failure and is retried. Redirects are not followed.
          </P>
          <CodeBlock
            language="json"
            code={`{
  "id": "6b0b26258924f86dc387a4e3",     // the event ID
  "type": "invoice.paid",
  "timestamp": "2026-01-15T10:24:05.113Z",
  "data": { "invoiceId": "inv_1042", "amount": 4900 }   // your payload
}`}
          />
          <Table aria-label="Request headers">
            <THead>
              <TR>
                <TH>Header</TH>
                <TH>Value</TH>
              </TR>
            </THead>
            <TBody>
              <TR>
                <TD className="font-mono text-[13px]">webhook-id</TD>
                <TD className="text-muted-foreground">
                  Unique per delivery, identical on every retry of it. Use it to deduplicate.
                </TD>
              </TR>
              <TR>
                <TD className="font-mono text-[13px]">webhook-timestamp</TD>
                <TD className="text-muted-foreground">
                  Unix time in seconds when this attempt was sent.
                </TD>
              </TR>
              <TR>
                <TD className="font-mono text-[13px]">webhook-signature</TD>
                <TD className="text-muted-foreground">
                  <C>v1,&lt;base64&gt;</C>. Several signatures, separated by spaces, while a secret
                  rotation is in its grace period.
                </TD>
              </TR>
            </TBody>
          </Table>
        </section>

        <section className="space-y-4">
          <H2 id="verifying-signatures">Verifying signatures</H2>
          <P>
            Always verify before trusting a request. The signature is{' '}
            <C>base64(HMAC-SHA256(key, &quot;id.timestamp.body&quot;))</C>, where <C>key</C> is the
            base64-decoded part of your <C>whsec_…</C> secret and <C>body</C> is the raw request
            body, byte for byte. Compare in constant time, and check every signature in the header.
          </P>
          <SpecCard />
          <CodeBlock tabs={verifyTabs} />
          <Banner tone="warning" title="Use the raw body">
            Parsing the JSON and serializing it again changes whitespace and key order, which breaks
            the signature. Verify first, parse second.
          </Banner>
          <P>
            <strong className="text-foreground">Rotating a secret:</strong> from the endpoint page,
            rotate the secret. For the next 24 hours both the new and the old secret sign each
            request. Deploy the new secret, and the old one expires on its own: no events are lost
            in between.
          </P>
        </section>

        <section className="space-y-4">
          <H2 id="replay-protection">Replay protection</H2>
          <P>
            A valid signature proves the request came from us, but not that it is fresh: someone who
            captured a request could send it again. The timestamp is part of what is signed, so it
            cannot be changed. Your receiver should reject requests whose <C>webhook-timestamp</C>{' '}
            is more than <strong className="text-foreground">5 minutes</strong> away from its own
            clock, in either direction, as the snippets above do.
          </P>
          <P>
            For stricter protection, remember the <C>webhook-id</C> values you have processed (for
            as long as your tolerance window, plus the retry period if you want exactly-once
            handling) and ignore repeats. Keep your server clock in sync (NTP).
          </P>
        </section>

        <section className="space-y-4">
          <H2 id="retry-policy">Retry policy</H2>
          <P>
            Failed deliveries are retried with exponential backoff and ±20% jitter, so a recovering
            endpoint is not hit by every retry at once. A <C>Retry-After</C> header on a <C>429</C>{' '}
            or <C>503</C> response is honoured as a minimum wait (up to 24 hours).
          </P>
          <Table aria-label="Default retry schedule">
            <THead>
              <TR>
                <TH>Attempt</TH>
                <TH>When</TH>
                <TH>Note</TH>
              </TR>
            </THead>
            <TBody>
              {SCHEDULE.map(([n, when, note]) => (
                <TR key={n}>
                  <TD className="tabular-nums">{n}</TD>
                  <TD>{when}</TD>
                  <TD className="text-muted-foreground">{note}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <P>
            You can lower the maximum attempts (1 to 8) in project settings. After the last attempt
            the delivery is marked <strong className="text-foreground">dead</strong>, and you can
            replay it from the dashboard. If an endpoint fails many times in a row (20 within 24
            hours by default) it is disabled automatically and you see a banner explaining why;
            re-enable it and replay the deliveries that were waiting.
          </P>
        </section>

        <section className="space-y-4">
          <H2 id="statuses">Delivery statuses</H2>
          <Table aria-label="Delivery statuses">
            <THead>
              <TR>
                <TH>Status</TH>
                <TH>Meaning</TH>
              </TR>
            </THead>
            <TBody>
              {[
                ['pending', 'Accepted and waiting for its first attempt.'],
                ['delivering', 'An attempt is in flight right now.'],
                ['succeeded', 'The endpoint answered with a 2xx.'],
                ['retrying', 'The last attempt failed; the next one is scheduled.'],
                [
                  'failed',
                  'Parked: the endpoint was disabled, so nothing was attempted. Re-enable it, then replay.',
                ],
                ['dead', 'Every attempt failed. Replay it manually once the endpoint is fixed.'],
              ].map(([s, d]) => (
                <TR key={s}>
                  <TD className="font-mono text-[13px]">{s}</TD>
                  <TD className="text-muted-foreground">{d}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </section>

        <section className="space-y-4">
          <H2 id="limits">Limits</H2>
          <ul className="list-disc space-y-1.5 pl-5 text-[15px] leading-7 text-muted-foreground">
            <li>Event payloads up to 256 KB.</li>
            <li>
              API requests are rate limited per key (600 per minute by default). You get <C>429</C>{' '}
              with a <C>Retry-After</C> hint.
            </li>
            <li>
              Endpoint URLs must be HTTPS and cannot point at private, loopback or link-local
              addresses.
            </li>
            <li>Response bodies are stored for the delivery log up to 10 KB.</li>
            <li>
              Data is kept for the project&apos;s retention period (30 days by default), then
              deleted.
            </li>
          </ul>
        </section>
      </article>
    </div>
  );
}

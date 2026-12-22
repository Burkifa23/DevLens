# DevLens dashboard

The Next.js app where developers sign in, create projects, receive spans and explore traces. It also serves the public landing page, `/demo` and `/docs`.

For how the whole system fits together, see [`docs/architecture.md`](../../docs/architecture.md).

## Run it

Follow [Run it locally](../../README.md#run-it-locally), then:

```bash
pnpm --filter dashboard dev    # http://localhost:3000
pnpm --filter dashboard test   # wipes the database in TEST_DATABASE_URL
```

Every setting is listed in [`.env.example`](../../.env.example). Without `RESEND_API_KEY`, account emails are written to `EMAIL_OUTBOX_DIR` as JSON, so you can open their links locally.

## Where things live

| Area | Start here |
|---|---|
| Login, sessions, GitHub | `auth.ts`, `lib/session.ts`, `lib/credentials.ts`, `lib/github-login.ts` |
| Login and sign-up limits | `lib/login-guard.ts` |
| Emails and their links | `lib/account-email.ts`, `lib/email.ts`, `lib/email-tokens.ts` |
| Projects and keys | `lib/projects.ts`, `app/projects/` |
| Ingest from the SDKs | `lib/ingest.ts` |
| Ingest from OpenTelemetry | `lib/otlp/` |
| Trace list | `lib/traces.ts`, `lib/verdict.ts` |
| Graph and timeline layout | `lib/trace-graph.ts` |
| Explorer UI | `components/trace-explorer.tsx` |
| Walk-through text | `lib/explain.ts` |
| AI export | `lib/context.ts`, `lib/context-query.ts` |
| Agent API and read tokens | `app/api/v1/`, `lib/agent-auth.ts`, `lib/read-token.ts` |
| Setup snippets for each stack | `lib/connect-backends.ts`, `lib/snippets.ts`, `lib/mcp-setup.ts` |
| Documentation pages | `app/docs/`, ordered by `lib/docs-nav.ts` |

Tests are in `test/`, named after the file they cover. Browser tests are in [`e2e/`](../../e2e).

## Rules to keep

- **Check access in every page, action and route.** Call `requireUserId()`, then `getOwnedProject()`. `proxy.ts` only redirects early; it isn't the security boundary.
- **Build AI exports and source links on the server only.** `lib/context.ts` must never reach a client component.
- **Build emailed links from `APP_URL`,** never from the request's `Host` header, which the sender controls.
- **Show telemetry as plain text.** Span names and error messages come from other people's apps.
- **Respect reduced motion.** One rule in `globals.css` turns off CSS animation. Anything timed in JavaScript must check `prefersReducedMotion()`.

## Design tokens

Defined in `app/globals.css` and used as Tailwind classes, such as `text-status-error`.

| Token | Use |
|---|---|
| `primary` | Buttons, focus rings and selection. Black in light mode, white in dark |
| `status-error` | Failures, and nothing else |
| `status-ok` | Successful spans, used sparingly |
| `kind-browser`, `kind-http`, `kind-function`, `kind-database` | Span kinds |
| `input` | Edges of controls, at 3:1 contrast |
| `border` | Decorative dividers |

- The interface is black, white and gray. Colour always means something, and never carries that meaning alone: pair it with an icon or text.
- Only the root cause is drawn in red on the graph. Spans the error passed through keep their kind's colour.
- Headings use Schibsted Grotesk and body text uses Geist. Monospace is for data: codes, `file:line`, ids and durations.
- Format dates with `lib/format.ts`, always in UTC.

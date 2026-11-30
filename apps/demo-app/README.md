# DevLens demo app

A tiny Next.js registration app with **intentional bugs**, instrumented with both DevLens SDKs. It exists so there is something real to debug: each button produces a trace that the dashboard can show as a graph, from the click in the browser down to the database query. Task 11's end-to-end tests drive this app.

Runs on **port 3001**. The dashboard (port 3000) receives its spans.

## Setup

1. Create the demo project and its keys (once): `pnpm --filter dashboard db:seed`. It prints `NEXT_PUBLIC_DEVLENS_KEY` and `DEVLENS_SECRET_KEY`. The secret key is shown only this once.
2. Create `apps/demo-app/.env` (gitignored), using the `apps/demo-app` block in the root `.env.example`:
   - `DATABASE_URL` / `DIRECT_URL`: the demo app's **own** `demo` database (pooled / direct URL on Neon).
   - `NEXT_PUBLIC_DEVLENS_ENDPOINT="http://localhost:3000/api/ingest"`.
   - The two keys from step 1.
3. Create the table: `pnpm --filter demo-app exec prisma migrate deploy`.
4. Run the dashboard (`pnpm --filter dashboard dev`) and the demo (`pnpm --filter demo-app dev`), then open http://localhost:3001.

For `.ts` source locations in a production build, start with `NODE_OPTIONS=--enable-source-maps`.

## Failure scenarios (how to trigger each one)

| Scenario | How to trigger it | What DevLens should show |
|---|---|---|
| **Duplicate email** | Register, then register again with the same email | One trace: `Submit registration` → `fetch POST /api/register` (409) → `POST /api/register` (returned 409, so `ok`) → `RegistrationService.registerUser` (error) → `DemoUser.create` (error, `P2002`, source `apps/demo-app/services/registration.ts:14`) |
| **Report crash** | Click **Generate report** | `Generate report` → `fetch POST /api/report` (500) → `POST /api/report` (error, `TypeError`, source in `apps/demo-app/services/report.ts`) |
| **Concurrent actions** | Click **Register twice concurrently** | Two separate traces named `Submit registration (concurrent)`, each with its own spans and none mixed up |
| **Request never reaches the server** | Stop the demo server, then submit the form from the still-open page | A browser-only trace whose fetch span holds the network error |

Check the stored spans directly (until the trace list and explorer are merged):

```sql
select "traceId", kind, name, status, "sourceFile", "sourceLine" from "Span" order by "startTime";
```

## How it works

1. **Browser.** `app/devlens-init.tsx` calls `init` with the **public** key when the page loads. Each button wraps its work in `track(name, fn)`. That creates a root `browser` span and hands `fn` a traced `fetch`, which records a child `fetch …` span and adds the `traceparent` header to the same-origin API call.
2. **Server.** Each route is wrapped in `withDevLens`. It reads `traceparent`, so the `http` span joins the browser's trace with the fetch span as its parent. `lib/devlens.ts` configures the Node SDK once with the **secret** key, the repo root (so source paths are repo-relative) and the deployed commit.
3. **Service and database.** The register route wraps the service call in `span("RegistrationService.registerUser")` (a `function` span). `lib/db.ts` wraps Prisma with `instrumentPrisma`, so `prisma.demoUser.create` becomes the `DemoUser.create` `database` span. Only the model and operation are stored, never the email or name.
4. **Failure.** A duplicate email makes Postgres reject the insert. Prisma throws `P2002`; the database and function spans record it with its source line; the route catches it and returns `409`. A returned 4xx keeps the http span `ok`: it was a handled answer, while the spans below it show where the error really happened. The report route does not catch its `TypeError`, so its http span is `error` and the request returns 500.
5. **Delivery.** Both SDKs send spans in the background to the dashboard's `POST /api/ingest`. If the dashboard is down or the keys are missing, the app behaves exactly the same; only the spans are lost.

## Key files

| Path | Role |
|---|---|
| `app/page.tsx` | Home page: registration form and the two scenario buttons, each wrapped in `track` |
| `app/devlens-init.tsx` | Client component that starts the browser SDK with the public key |
| `app/layout.tsx` | Root layout; renders `DevLensInit` on every page |
| `app/api/register/route.ts` | `POST /api/register`: validates input, `span` around the service, P2002 → 409 |
| `app/api/report/route.ts` | `POST /api/report`: calls the buggy report service; always 500 |
| `services/registration.ts` | `registerUser`: the `DemoUser.create` query (line 14, intentional duplicate-email failure) |
| `services/report.ts` | `generateReport`: intentional `TypeError` |
| `lib/devlens.ts` | Configures the Node SDK (secret key, repo root, commit SHA) |
| `lib/db.ts` | Prisma client for the `demo` database, wrapped with `instrumentPrisma` |
| `prisma/schema.prisma` | `DemoUser { id, email @unique, name }` |
| `next.config.ts` | Compiles the TypeScript SDK packages; keeps server source maps |

## Viva questions

1. **How does a click in the browser end up in the same trace as the database query?** `track` creates the trace and its fetch span adds `traceparent: 00-<traceId>-<fetch span id>-01`. `withDevLens` reads it, so the http span uses the same trace ID with the fetch span as parent. On the server, AsyncLocalStorage carries that context to `span` and the Prisma hook.
2. **Why is the http span `ok` when registration fails?** The route caught the Prisma error and *chose* to return 409. The plan's HTTP status policy keeps returned 4xx `ok`. The function and database spans are `error` because their code really threw, so the graph still points at the real cause.
3. **Why does the browser get the public key and the server the secret key?** Anything in the browser is visible to users. The public key can only submit `browser` spans from the allowed Origin, so leaking it does little. The secret key stays on the server (no `NEXT_PUBLIC_` prefix) and is stored only as a hash in the dashboard.
4. **Is the user's email stored in DevLens?** No. Database spans store only the model and operation, never query arguments. Prisma error messages are trimmed to the code and reason, and the sanitizer redacts emails in free text.
5. **What happens to the app if the dashboard is down?** Nothing visible. Spans are sent in the background with a timeout and at most one retry; failures only lose spans and never change what the app returns.

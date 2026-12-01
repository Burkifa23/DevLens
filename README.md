# DevLens

DevLens is a visual debugging tool for Next.js apps. It traces a failure from the browser click through the Next.js server to the database query, draws it as an interactive graph, and exports the failing path as context for an AI coding agent: copied as a Markdown prompt, downloaded as JSON, or fetched by the agent itself through the DevLens MCP server.

CS341 Web Technologies group project (5 members). Full design and viva study guide: [`docs/architecture.md`](docs/architecture.md). Implementation contracts: [`docs/superpowers/plans/2026-11-20-devlens-mvp.md`](docs/superpowers/plans/2026-11-20-devlens-mvp.md).

**Deployed:** not yet (dashboard and demo URLs and the status page will be added here).

## Architecture

```
┌──────────────── demo-app (port 3001) ────────────────┐
│ Browser: @devlens/sdk-browser  ── fetch + traceparent ─┼─► Next.js API: @devlens/sdk-node
└───────────┬──────────────────────────────────────────┘           │ (http, function, database spans)
            │ spans (public key)                                    │ spans (secret key)
            ▼                                                       ▼
┌──────────────────────── dashboard (port 3000) ───────────────────────────┐
│ POST /api/ingest → validate → check key/origin → rate limit → sanitize → │
│ PostgreSQL (Span table) → trace list → React Flow explorer → JSON export │
└──────────────────────────────────────────────────────────────────────────┘
```

| Folder | What it is |
|---|---|
| `packages/shared` | Span schema, `traceparent` helpers, sanitizer |
| `packages/sdk-browser` | Browser SDK: tracked actions, their `fetch` calls, uncaught errors |
| `packages/sdk-node` | Server SDK: request, function and Prisma spans |
| `apps/dashboard` | Next.js dashboard: auth, projects and keys, ingest, trace list, explorer, AI export |
| `apps/demo-app` | Instrumented sample app with intentional failures |
| `packages/mcp` | Read-only MCP server, so an AI coding agent can list failing traces and fetch their context itself |
| `e2e` | Playwright end-to-end tests |

## Local setup

Needs Node 22+, pnpm (via `corepack`) and PostgreSQL 16 (`docker compose up -d`, or a Neon project).

1. `corepack enable` then `pnpm install`.
2. Copy the blocks of `.env.example` into `apps/dashboard/.env` and `apps/demo-app/.env`. Each app has its **own** database (`devlens` and `demo`).
3. Migrate: `pnpm --filter dashboard exec prisma migrate deploy` and `pnpm --filter demo-app exec prisma migrate deploy`.
4. Seed: `pnpm --filter dashboard db:seed`. It creates `demo@devlens.test` (password = `SEED_PASSWORD`) and the "Demo" project (allowed origin `DEMO_ORIGIN`, default `http://localhost:3001`), and prints the project's keys **once**. Put them in `apps/demo-app/.env`.
5. Run: `pnpm --filter dashboard dev` (http://localhost:3000) and `pnpm --filter demo-app dev` (http://localhost:3001).

How to trigger each failure: [`apps/demo-app/README.md`](apps/demo-app/README.md).

## Using the SDKs

```ts
// Server (lib/devlens.ts): secret key, server only.
import path from "node:path";
import { configure } from "@devlens/sdk-node";
configure({
  endpoint: process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT!,
  secretKey: process.env.DEVLENS_SECRET_KEY!,
  repoRoot: path.resolve(process.cwd(), "../.."),
  commitSha: process.env.RENDER_GIT_COMMIT,
});

// Route: one http span per request, continuing the browser's trace.
export const POST = withDevLens("POST /api/register", async (req) => { /* … */ });

// Browser: public key; track() gives the action its own traced fetch.
init({ endpoint, publicKey });
await track("Submit registration", (fetch) => fetch("/api/register", { method: "POST", body }));
```

Details: [`packages/sdk-node/README.md`](packages/sdk-node/README.md), [`packages/sdk-browser/README.md`](packages/sdk-browser/README.md). To let a coding agent read traces itself, see [`packages/mcp/README.md`](packages/mcp/README.md).

## Security model (short version)

- **Two keys.** The browser only ever holds the public `pk_` key, which can submit only `browser` spans from an allowed Origin. The server uses the secret `sk_` key, shown once and stored as a SHA-256 hash.
- **No sensitive data stored.** Sanitization drops sensitive attributes, redacts emails and bearer tokens, and database spans record only model and operation, never query arguments.
- **Provenance.** The server labels each span `browser-public` or `server-secret` from the key it verified; clients can't set it. Only server spans get GitHub source links.
- **Telemetry never breaks the app.** SDK failures only lose spans.
- **Health checks reveal nothing** beyond `{ ok, db }`.

Full model: [`docs/architecture.md` §6](docs/architecture.md).

## Running the tests

| What | Command |
|---|---|
| Typecheck | `pnpm typecheck` |
| Lint (packages, apps and e2e) | `pnpm lint` |
| Unit and integration tests | `pnpm test` |
| End to end (Playwright, Chromium) | `pnpm exec playwright install chromium` once, then `pnpm e2e` |

The dashboard tests and `pnpm e2e` both use `TEST_DATABASE_URL`, which must name a database ending in `_test`: they wipe it. `pnpm e2e` first runs `e2e/prepare.ts` (migrate, wipe, create a test user and Demo project), then builds both apps and starts them on ports 3100 (dashboard) and 3101 (demo), plus cross-origin fixture servers on 3102/3103. Those ports never clash with your dev servers on 3000/3001. The suites cover the debugging flow, AI export parity, cross-origin tracing and the ingest rate limit.

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs typecheck, lint, all tests and the e2e suite on every push and pull request, against a fresh Postgres 16.

## Deployment

Both apps run as long-lived Node web services on Render (not serverless: the SDK sends spans after the response), with Postgres on Neon. [`render.yaml`](render.yaml) is a Render Blueprint describing both services, their build and start commands, the `/api/health` health check and every environment variable; its header lists the first-deploy order (create services → seed → give the demo its keys → redeploy the demo). Free Render services sleep when idle, so keep them awake only during demo and grading week.

## Usability study protocol

Goal: check whether DevLens helps someone find a bug faster than server logs.

1. Recruit 2–3 students who haven't seen the demo app's code.
2. Seed the bug: register the same email twice on the demo app.
3. Group A gets only the demo server's terminal logs; group B gets the DevLens dashboard. Swap tools for a second, different failure (Generate report).
4. Task: "Find the file and line that failed and say why." Time each attempt (stop at 10 minutes).
5. Record time taken and whether the answer was correct (file, line, cause), plus one sentence of feedback.
6. Report the results as a small table. With 2–3 people this is a sanity check, not a statistically significant result.

## Team

| Member | Area | Tasks |
|---|---|---|
| 1 | Instrumentation (SDKs) | 5, 6 |
| 2 | Backend and security | 3, 4 |
| 3 | Data and auth | 2, 8 |
| 4 | Visualization | 9, 10 |
| 5 | Product and integration | 1, 7, 11 |

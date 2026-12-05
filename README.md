# DevLens

DevLens follows a failure from the click to the database. It traces each request from the browser through your server to the database query, draws it as an interactive graph that points at the step that broke, and hands that evidence to your AI coding agent: copied as a Markdown prompt, downloaded as JSON, or fetched by the agent itself through the DevLens MCP server.

- **Live:** [devlenshq.dev](https://devlenshq.dev) (dashboard) and [demo.devlenshq.dev](https://demo.devlenshq.dev) (the instrumented demo app). To run it yourself, see Local setup below.
- **Works with:**
  - Next.js through the DevLens SDKs;
  - any other backend (Python, Java/Kotlin, .NET, Node.js, PHP, Go, Ruby) through OpenTelemetry;
  - any web frontend through the browser SDK.
- **Packages on npm:** [`@devlenshq/sdk-browser`](https://www.npmjs.com/package/@devlenshq/sdk-browser), [`@devlenshq/sdk-node`](https://www.npmjs.com/package/@devlenshq/sdk-node), [`@devlenshq/mcp`](https://www.npmjs.com/package/@devlenshq/mcp). MIT licensed.
- **Design, security model and viva study guide:** [`docs/architecture.md`](docs/architecture.md). Quiz yourself with an agent: [`docs/viva-quiz.md`](docs/viva-quiz.md). Implementation contracts: [`docs/superpowers/plans/2026-11-20-devlens-mvp.md`](docs/superpowers/plans/2026-11-20-devlens-mvp.md).

## Project brief

**What it is.** A full-stack web application plus three npm packages. A developer adds the DevLens SDKs to their own app. When a user action fails, DevLens shows the whole failing path in one interactive graph (browser → server → database), points at the step that broke with its `file:line`, and exports that evidence for an AI coding agent.

**Technology stack.**
- **Language:** TypeScript everywhere: SDKs, API and UI share one language and one `Span` type.
- **Framework:** Next.js 16 (App Router, React 19 server components, server actions, route handlers), on Node.js 22.
- **Database:** PostgreSQL 16 through Prisma 7 (Neon in production).
- **UI:** Tailwind CSS 4, shadcn/ui on Base UI, and React Flow (`@xyflow/react`) for the graph.
- **Auth:** Auth.js (next-auth v5) with email + password (bcrypt) and GitHub OAuth; signed JWT session cookies.
- **Validation:** zod schemas at every trust boundary.
- **Email:** Resend.
- **Tests:** Vitest (unit and integration against a real Postgres) and Playwright (end to end), run by GitHub Actions on every push.

**Architecture.**
- A **pnpm monorepo** with two apps and four packages. The shared package is the contract: the span schema, the `traceparent` helpers and the sanitizer.
- Two SDKs record spans in the instrumented app. The browser SDK uses the public key; the Node SDK uses the secret key.
- The W3C `traceparent` header joins the browser's half of a trace to the server's half.
- Both SDKs send spans to the dashboard's ingest API. The ingest API validates each request, checks the key and origin, rate-limits, sanitizes and stores.
- The dashboard server derives traces from stored spans when you look at them (there is no Trace table). It draws them with React Flow and builds the AI export on the server.
- The MCP server lets a coding agent fetch the same export itself with a read-only token.

**Deployment.**
- Two long-running Node services on Railway: the dashboard at devlenshq.dev and the demo app at demo.devlenshq.dev. They are not serverless, because the SDK sends spans after the response and a frozen function would lose them.
- Each app has its own Postgres database on Neon. Migrations run as Railway's pre-deploy step.
- DNS is on Cloudflare; email is sent by Resend; uptime is monitored on `/api/health`.
- The SDKs and the MCP server are published to npm as `@devlenshq/*`.

**Data persistence.**
- Everything is stored server-side in PostgreSQL: users, emailed-link tokens, projects and spans. The browser keeps only two small UI flags: whether keyboard shortcuts are on (`localStorage`) and whether a trace's graph has already been drawn in this tab (`sessionStorage`).
- Secrets are stored only as hashes: bcrypt for passwords, SHA-256 for secret keys, read tokens and emailed links.
- Spans keep only allowlisted, sanitized fields; query arguments and request bodies are never stored.

**Structure and maintainability.**
- **One responsibility per package.** Shared types and rules live in `packages/shared`, so the SDKs and the dashboard can't drift apart.
- **Pure logic is separate from pages.** Most logic sits in plain functions under `apps/dashboard/lib/` (graph building, AI context, ingest), which are unit-tested without a browser or React.
- **Explained in place.** Every exported function has a doc comment saying what it does and why. Each folder has a README with *How it works*, *Key files* and *Viva questions*, and [`docs/architecture.md`](docs/architecture.md) records the design decisions.
- **Checked on every push.** Prettier (100-character lines), ESLint, strict TypeScript and CI keep it consistent.

**Studying for the viva:** [`docs/viva-quiz.md`](docs/viva-quiz.md) shows how to have your own AI agent quiz you on this codebase.

## Architecture

```
┌──────────────── demo-app (port 3001) ─────────────────┐
│ Browser: @devlenshq/sdk-browser ── fetch + traceparent ┼─► Next.js API: @devlenshq/sdk-node
└───────────┬───────────────────────────────────────────┘          │ (http, function, database spans)
            │ spans (public key)                                     │ spans (secret key)
            ▼                                                        ▼
┌──────────────────────── dashboard (port 3000) ──────────────────────────────┐
│ POST /api/ingest  ─┐                                                         │
│ POST /api/otlp/v1/traces (OpenTelemetry, any backend) ─┴─► validate → check  │
│ key/origin → rate limit → sanitize → PostgreSQL (Span table) → trace list →  │
│ React Flow explorer → AI export (copy, JSON, MCP)                            │
└──────────────────────────────────────────────────────────────────────────────┘
```

| Folder | What it is |
|---|---|
| `packages/shared` | Span schema, `traceparent` helpers, sanitizer |
| `packages/sdk-browser` | Browser SDK: tracked actions, their `fetch` calls, uncaught errors |
| `packages/sdk-node` | Server SDK: request, function and Prisma spans |
| `packages/mcp` | Read-only MCP server, so an AI coding agent can list failing traces and fetch their context itself |
| `apps/dashboard` | Next.js dashboard: accounts (with email confirmation and password reset), projects and keys, ingest (DevLens SDK and OpenTelemetry), trace list, explorer, AI export, built-in docs at `/docs` |
| `apps/demo-app` | Instrumented sample app with intentional failures |
| `e2e` | Playwright end-to-end tests |

### Config and metadata files

What each non-code file at the edges of the repository is for. JSON files can't hold comments, so they are explained here; the others explain themselves in comments.

| File | What it says about the project |
|---|---|
| `package.json` (root) | The monorepo's own manifest: the `packageManager` (pnpm 10) and the Node version (`engines`, 22.18+). Also the scripts every member runs (`test`, `typecheck`, `lint`, `e2e`, `format`, `check:packages`) and the shared dev tools (TypeScript, ESLint, Prettier, Playwright). |
| `pnpm-workspace.yaml` | Makes this a **pnpm workspace (monorepo)**: every folder under `apps/` and `packages/` is a package. `workspace:*` dependencies link them to each other's source. |
| `pnpm-lock.yaml` | Generated by pnpm: the exact version of every installed dependency, so CI and every member install the same thing (`pnpm install --frozen-lockfile`). Never edited by hand. |
| `apps/*/package.json` | Each app's dependencies and scripts. `build` runs `prisma generate` (creates the typed database client) before `next build`. |
| `packages/*/package.json` | Published npm packages (`@devlenshq/*`, MIT). `exports` points at `src/index.ts` for use inside the repo; `publishConfig.exports` swaps in `dist/` when published. `files: ["dist"]` ships only the build. The MCP server has a `bin` (a command) instead of exports. |
| `tsconfig.base.json`, `*/tsconfig.json`, `packages/*/tsconfig.build.json` | TypeScript settings: strict mode everywhere; the build configs produce the npm packages' JavaScript. |
| `apps/*/next.config.ts` | Next.js settings: Tailwind through Turbopack; the demo app compiles the SDKs from source and keeps server source maps (so error `file:line` points at `.ts` files). |
| `apps/*/prisma/schema.prisma` | The data model (`User`, `EmailToken`, `Project`, `Span`), with indexes and the reason for each. |
| `apps/*/prisma/migrations/` | Generated SQL, one folder per schema change, applied in order by `prisma migrate deploy` (Railway's pre-deploy step). Never edited after they're applied: Prisma checks them. |
| `apps/*/prisma.config.ts` | The Prisma CLI's settings: migrations use `DIRECT_URL` (Neon's direct connection); the app uses the pooled `DATABASE_URL`. |
| `apps/dashboard/components.json` | shadcn/ui's settings (style, Tailwind CSS file, import aliases), used when adding a UI component. The components are copied into `components/ui/` as source. |
| `apps/dashboard/lib/otlp/otlp-proto.json` | Generated (`scripts/generate-otlp-proto.mjs`): OpenTelemetry's protobuf schema as JSON, so the OTLP endpoint can decode binary traces without downloading anything. |
| `.env.example` | Every environment variable both apps read, with comments; real values live in each app's `.env` (git-ignored) and in Railway. |
| `docker-compose.yml`, `docker/init.sql` | A **local development** Postgres 16 with the three databases (`devlens`, `devlens_test`, `demo`). Production doesn't use Docker: it runs on Railway with Neon. |
| `.github/workflows/ci.yml` | Continuous integration on every push: migrations on a fresh Postgres 16, format check, typecheck, lint, unit tests, then the end-to-end suite. |
| `playwright.config.ts`, `apps/*/vitest.config.ts`, `packages/*/vitest.config.ts` | Test runners: Playwright starts production builds of both apps for end-to-end tests; Vitest runs unit and integration tests (the dashboard's against a `*_test` database). |
| `eslint.config.mjs`, `apps/*/eslint.config.mjs` | Lint rules: TypeScript-ESLint for the packages, Next.js's rules for the apps. |
| `.prettierrc.json`, `.prettierignore` | Code formatting: Prettier with 100-character lines. |
| `.git-blame-ignore-revs` | Formatting-only commits that `git blame` skips, so blame still shows who wrote each line. |
| `.gitignore` | Keeps secrets (`.env`), builds and generated files out of git. |
| `LICENSE`, `packages/*/LICENSE` | MIT licence, for the repository and each published package. |
| `AGENTS.md`, `CLAUDE.md`, `apps/*/AGENTS.md` | Instructions for AI coding agents working in the repo (the apps' files are added by Next.js). |
| `.claude/launch.json` | Launch settings an AI coding tool uses to start the apps locally (dev and production modes). |
| `chat.md` | The original design discussion, kept as history; it is not a specification, and later decisions override it. |
| `e2e/fixtures/` | Test-only apps for the end-to-end suite: a page and API on other origins, and a small Python Flask app instrumented with OpenTelemetry. |

## Local setup

Needs Node 22+, pnpm (via `corepack`) and PostgreSQL 16 (`docker compose up -d`, or a Neon project).

1. `corepack enable`, then `pnpm install`.
2. Copy the blocks of `.env.example` into `apps/dashboard/.env` and `apps/demo-app/.env`. Each app has its **own** database (`devlens` and `demo`).
3. Migrate: `pnpm --filter dashboard exec prisma migrate deploy` and `pnpm --filter demo-app exec prisma migrate deploy`.
4. Seed: `pnpm --filter dashboard db:seed`. It creates:
   - the user `demo@devlens.test` (password = `SEED_PASSWORD`);
   - the "Demo" project (allowed origin `DEMO_ORIGIN`, default `http://localhost:3001`).

   It prints the project's keys **once**. Put them in `apps/demo-app/.env`.
5. Run: `pnpm --filter dashboard dev` (http://localhost:3000) and `pnpm --filter demo-app dev` (http://localhost:3001).

How to trigger each failure: [`apps/demo-app/README.md`](apps/demo-app/README.md).

**Email** (confirm your email, reset your password) is sent with Resend when `RESEND_API_KEY` is set. Without it, set `EMAIL_OUTBOX_DIR` and each email is written there as a JSON file instead. The settings are in [`apps/dashboard/README.md`](apps/dashboard/README.md).

## Using DevLens in your app

The dashboard's **Connect a backend** picker (and [`/docs`](apps/dashboard/app/docs)) gives the exact steps for each stack, with your keys filled in. For Next.js:

```ts
// Server (lib/devlens.ts): secret key, server only.
import path from "node:path";
import { configure } from "@devlenshq/sdk-node";
configure({
  endpoint: process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT!,
  secretKey: process.env.DEVLENS_SECRET_KEY!,
  repoRoot: path.resolve(process.cwd()), // file:line relative to your repository
  commitSha: process.env.RAILWAY_GIT_COMMIT_SHA, // optional: links to the exact line on GitHub
});

// Route: one http span per request, continuing the browser's trace.
export const POST = withDevLens("POST /api/register", async (req) => { /* … */ });

// Browser: public key; track() gives the action its own traced fetch.
init({ endpoint, publicKey });
await track("Submit registration", (fetch) => fetch("/api/register", { method: "POST", body }));
```

**Any other backend:** point your language's OpenTelemetry exporter at `<dashboard>/api/otlp/v1/traces` with the header `x-devlens-key=<secret key>`. Most languages need no code changes.

**Details:**
- the SDKs: [`packages/sdk-node/README.md`](packages/sdk-node/README.md), [`packages/sdk-browser/README.md`](packages/sdk-browser/README.md);
- letting a coding agent read traces itself: [`packages/mcp/README.md`](packages/mcp/README.md).

## Security model (short version)

- **Two keys.** The browser only ever holds the public `pk_` key, which can submit only `browser` spans from an allowed Origin. The server uses the secret `sk_` key, shown once and stored as a SHA-256 hash.
- **No sensitive data stored.** Sanitization drops sensitive attributes and redacts emails and bearer tokens. Database spans record only the model and operation, never query arguments. OpenTelemetry data passes through an allowlist.
- **Provenance.** The server labels each span `browser-public` or `server-secret` from the key it verified; clients can't set it. Only server spans get GitHub source links.
- **Accounts:**
  - bcrypt passwords and login limits;
  - revocable 7-day sessions ("Log out everywhere");
  - GitHub login only through a verified email;
  - emailed links that are hashed, single-use and short-lived.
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

The dashboard tests and `pnpm e2e` both use `TEST_DATABASE_URL`, which must name a database ending in `_test`: they wipe it.

`pnpm e2e`:
- first runs `e2e/prepare.ts`, which migrates and wipes the test database and creates a test user and Demo project;
- then builds both apps and starts them on ports 3100 (dashboard) and 3101 (demo), plus fixture servers on 3102–3104 (cross-origin pages and a Python OpenTelemetry app). Those ports never clash with your dev servers on 3000/3001.

The suites cover:
- the debugging flow, AI export parity, cross-origin tracing and the ingest rate limit;
- OpenTelemetry from a real Python app (opt-in: set `DEVLENS_E2E_PYTHON=1`; it needs Python and isn't run in CI);
- accounts and email;
- settings, the landing page and responsive layout.

The e2e suite runs on macOS, Linux and Windows.

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs typecheck, lint, all tests and the e2e suite on every push and pull request, against a fresh Postgres 16.

## Deployment

Both apps run as long-lived Node web services on Railway (not serverless: the SDK sends spans after the response), with Postgres on Neon, the domain on Cloudflare and email through Resend.

The two Railway services are set up in Railway's dashboard. Every setting (build, pre-deploy and start commands, the `/api/health` health check and each environment variable) and the step-by-step **deployment checklist** (domains and TLS, seeding the demo, GitHub login, email, final checks) are in [`docs/architecture.md`, section 6b](docs/architecture.md).

## Usability study protocol

Goal: check whether DevLens helps someone find a bug faster than server logs.

1. Recruit 2–3 students who haven't seen the demo app's code.
2. Seed the bug: register the same email twice on the demo app.
3. Group A gets only the demo server's terminal logs; group B gets the DevLens dashboard. Swap tools for a second, different failure (Generate report).
4. Task: "Find the file and line that failed and say why." Time each attempt (stop at 10 minutes).
5. Record the time taken and whether the answer was correct (file, line, cause), plus one sentence of feedback.
6. Report the results as a small table. With 2–3 people this is a sanity check, not a statistically significant result.

## Team

DevLens started as a CS341 Web Technologies group project (5 members).

| Member | Area | Tasks |
|---|---|---|
| 1 | Instrumentation (SDKs) | 5, 6 |
| 2 | Backend and security | 3, 4 |
| 3 | Data and auth | 2, 8 |
| 4 | Visualization | 9, 10 |
| 5 | Product and integration | 1, 7, 11 |

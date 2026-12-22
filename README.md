# DevLens

[![CI](https://github.com/Burkifa23/DevLens/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Burkifa23/DevLens/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@devlenshq/sdk-node?label=%40devlenshq%2Fsdk-node)](https://www.npmjs.com/package/@devlenshq/sdk-node)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

DevLens follows a failure from the click in the browser, through the server, to the database query that broke. It draws the whole path as one graph, points at the step that failed, and hands that evidence to your AI coding agent.

**[Try the demo](https://devlenshq.dev/demo)** (no sign-up) · [Documentation](https://devlenshq.dev/docs) · [Use it on your project](https://devlenshq.dev/signup)

![A failed registration in DevLens: the click, the request and the service call lead to DemoUser.create, marked as the root cause with its error code and registration.ts:14](docs/images/explorer.png)

## What it does

- **One graph per failure.** Browser, server and database steps share one trace, so you see how the request got to the error.
- **The line that failed.** Each failing step shows its error code and, when it was captured, its `file:line`.
- **Context for coding agents.** Copy the failing path as a prompt, download it as JSON, or let the agent fetch it through the read-only MCP server.
- **Any backend.** Next.js uses the DevLens SDKs. Python, Java, .NET, Go, PHP, Ruby and Node.js send standard OpenTelemetry traces.
- **No request data stored.** DevLens never records request bodies or query arguments, and redacts emails and tokens it finds in error messages.

DevLens shows only the code you instrument. The step it marks as the root cause is the deepest one that failed: the best place to start looking, not proof.

## Use it in your app

Create a project at [devlenshq.dev](https://devlenshq.dev) (or on your own instance) to get its keys. For Next.js:

```sh
npm install @devlenshq/sdk-browser @devlenshq/sdk-node
```

```ts
// lib/devlens.ts (server only)
import { configure } from "@devlenshq/sdk-node";

configure({
  endpoint: process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT!,
  secretKey: process.env.DEVLENS_SECRET_KEY!,
  repoRoot: process.cwd(),
});
```

```ts
// app/api/register/route.ts
import "@/lib/devlens";
import { withDevLens } from "@devlenshq/sdk-node";

export const POST = withDevLens("POST /api/register", async (req) => {
  // your handler
});
```

```ts
// In the browser: call init() once, then wrap the actions you want to trace.
import { init, track } from "@devlenshq/sdk-browser";

init({ endpoint, publicKey });
await track("Submit registration", (fetch) => fetch("/api/register", { method: "POST", body }));
```

For any other backend, point its OpenTelemetry exporter at `<dashboard>/api/otlp/v1/traces` with the header `x-devlens-key=<secret key>`. The dashboard's **Connect a backend** picker gives the exact steps for each language.

| Package | |
|---|---|
| [`@devlenshq/sdk-browser`](packages/sdk-browser/README.md) | Traces user actions, their `fetch` calls and uncaught errors |
| [`@devlenshq/sdk-node`](packages/sdk-node/README.md) | Traces requests, functions and Prisma queries |
| [`@devlenshq/mcp`](packages/mcp/README.md) | Lets a coding agent list failing traces and read their context |

## Run it locally

You need Node 22.18 or newer, [Corepack](https://nodejs.org/api/corepack.html) and PostgreSQL 16.

1. Install the dependencies and start the database:

   ```sh
   corepack enable
   pnpm install
   docker compose up -d
   ```

2. Copy each app's block of [`.env.example`](.env.example) into `apps/dashboard/.env` and `apps/demo-app/.env`. Set `AUTH_SECRET` and `SEED_PASSWORD`.
3. Create the tables, then a demo user and project:

   ```sh
   pnpm --filter dashboard exec prisma migrate deploy
   pnpm --filter demo-app exec prisma migrate deploy
   pnpm --filter dashboard db:seed
   ```

   The seed prints the project's two keys once. Put them in `apps/demo-app/.env`.
4. Start each app in its own terminal:

   ```sh
   pnpm --filter dashboard dev   # http://localhost:3000
   pnpm --filter demo-app dev    # http://localhost:3001
   ```

Log in as `demo@devlens.test` with your `SEED_PASSWORD`, then register twice with the same email in the demo app. The failed trace appears in the dashboard. The [demo app's README](apps/demo-app/README.md) lists the other failures you can trigger.

## How it works

```
Browser SDK ── fetch + traceparent ──► your server (Node SDK or OpenTelemetry)
     │                                          │
     │ spans, public key                        │ spans, secret key
     ▼                                          ▼
Dashboard: validate → check key → rate limit → sanitize → PostgreSQL
                                                              │
                              trace list → graph → AI export (copy, JSON, MCP)
```

The W3C `traceparent` header joins the browser's half of a trace to the server's. The dashboard stores individual spans and builds each trace from them when you open it.

| Folder | |
|---|---|
| `apps/dashboard` | The Next.js dashboard: accounts, ingest, trace explorer, export, docs |
| `apps/demo-app` | A small instrumented app that fails on purpose |
| `packages/` | The SDKs, the MCP server and the span format they share |
| `e2e/` | Playwright end-to-end tests |

- [Architecture](docs/architecture.md): data model, security model and design decisions
- [Deployment](docs/deployment.md): hosting, environment variables and publishing
- [Contributing](CONTRIBUTING.md): tests and conventions

Built with TypeScript, Next.js, React Flow, Prisma and PostgreSQL.

## Team

[Albert Quainoo](https://github.com/Albert-Quainoo), [Frank Kwizera Mugwaneza](https://github.com/Burkifa23), [Amy Addo](https://github.com/itz-Amy), [Vera Dugah](https://github.com/Vera-Dugah) and [Joy Addy](https://github.com/joyy-atschool).

## License

[MIT](LICENSE)

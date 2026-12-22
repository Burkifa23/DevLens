# Instructions for AI coding agents

DevLens traces a failure from a browser click through the server to the database, shows it as an interactive graph, and exports the failing path as context for coding agents.

Read [`docs/architecture.md`](docs/architecture.md) before changing how data flows, and the README of the app or package you are editing. Setup is in [`README.md`](README.md); checks and conventions are in [`CONTRIBUTING.md`](CONTRIBUTING.md) and apply to you too.

## Rules

- Write the test first, watch it fail, then implement.
- Keep changes small. Don't add dependencies or abstractions the task doesn't need.
- Use the Node runtime for server code, never Edge: the SDK relies on `AsyncLocalStorage`.
- Keep the `demoUser.create` query on line 14 of `apps/demo-app/services/registration.ts`. Tests and the sample trace point at it.
- Keep code and comments within 100 characters per line. Comments say why, not what.
- Commit, push or merge only when the person you are working with asks you to.

## Layout

| Folder | |
|---|---|
| `apps/dashboard` | Next.js dashboard: accounts, projects, ingest, trace explorer, AI export, `/docs`, `/demo` |
| `apps/demo-app` | Instrumented sample app with intentional failures |
| `packages/shared` | Span schema, `traceparent` helpers, sanitizer |
| `packages/sdk-node`, `packages/sdk-browser` | The SDKs |
| `packages/mcp` | Read-only MCP server |
| `e2e` | Playwright end-to-end tests |

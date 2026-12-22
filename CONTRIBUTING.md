# Contributing

Bug reports and pull requests are welcome. For a larger change, open an issue first so we can agree on the approach.

Set up the project with [Run it locally](README.md#run-it-locally), then work on a branch.

## Checks

CI runs these on every push and pull request:

| Command | What it checks |
|---|---|
| `pnpm typecheck` | TypeScript, in strict mode |
| `pnpm lint` | ESLint |
| `pnpm format:check` | Prettier (`pnpm format` fixes it) |
| `pnpm test` | Unit and integration tests |
| `pnpm e2e` | End-to-end tests in Chromium |

The dashboard tests and `pnpm e2e` **wipe the database** in `TEST_DATABASE_URL`. Its name must end in `_test`.

Before the first end-to-end run, install the browser with `pnpm exec playwright install chromium`. The suite builds both apps and serves them on ports 3100 and 3101, so it doesn't clash with your dev servers. The Python OpenTelemetry test is opt-in: set `DEVLENS_E2E_PYTHON=1`.

If you change a published package, also run `pnpm check:packages`. It installs the packed packages in an empty project and starts the MCP server.

## Conventions

- Add a test with every behaviour change.
- Telemetry must never break the instrumented app. SDK failures may only lose spans.
- Never store secrets, personal data or query arguments, and never guess a source location.
- Give exported functions, types and components a short doc comment that says why they exist.
- Database migrations only add things. [Deployment](docs/deployment.md) explains why.
- Update [`docs/architecture.md`](docs/architecture.md) when you change the data flow, data model or security model.

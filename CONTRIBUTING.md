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
- Database migrations only add things. [Deployment](docs/deployment.md) explains why.
- Update [`docs/architecture.md`](docs/architecture.md) when you change the data flow, data model or security model.

## Quality bar

The bar is the same whether a person or a coding agent wrote the change. You answer for every line you submit, so read all of it and be ready to explain it.

**Code**

- Make the smallest change that solves the problem. Every changed line serves the purpose of the pull request; unrelated clean-up goes in its own.
- Match the file you are in: its names, structure and error handling. Search for an existing helper, component or type before writing one.
- Add an abstraction, option or dependency when something needs it today.
- Validate data where it enters (requests, environment variables, other services), then trust the types.
- A `catch` handles the failure or says in a comment why ignoring it is safe.
- Comments give the reason the code can't show, in a line or two. Exported functions, types and components get one that says why they exist. History belongs in the commit message.
- A test checks behaviour that a user or caller would notice, and fails without your change.
- Build dashboard UI from `components/ui` and the colours in `app/globals.css`. It must work with a keyboard and with reduced motion.

**Writing** (docs, comments, UI text, commits and pull requests)

- Use short, plain sentences, and lead with what the reader needs.
- State facts you can point to in the code or a test. Leave out praise such as "robust" or "seamless".
- Keep each fact in one place and link to it. Edit the existing page before adding a new one.
- Use punctuation other than em dashes, and no emoji.

**Commits and pull requests**

- Give each pull request one purpose.
- Start the title with a type, as in `fix: keep the trace open after a refresh`. Types are `feat`, `fix`, `docs`, `test`, `perf`, `style`, `ci` and `chore`.
- Say what was wrong, what changed and how you checked it. Include a screenshot for UI changes.
- Leave out plans, agent notes and generated reports.

## Review

A change is ready to merge when CI passes and it meets the quality bar. Working code that misses the bar still needs changes.

Reviewers look at correctness and security first, then whether the change is needed and as small as it can be, then tests, then code and writing. Comments name the line, the problem and a fix. Formatting is left to Prettier.

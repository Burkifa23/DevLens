# DevLens — instructions for AI coding agents

DevLens is a visual debugging tool that traces a failure from a browser click through the server to the database, shows it as an interactive React Flow graph, and exports the failing path as context for an AI coding agent (copied, downloaded, or fetched through its MCP server). It started as a CS341 Web Technologies group project (5 members) and is live at devlenshq.dev.

**Studying for the viva?** If a team member asks you to quiz them, follow [`docs/viva-quiz.md`](docs/viva-quiz.md).

## Read these first

Authority, highest first (current human instructions take precedence):

1. `AGENTS.md` — collaboration rules and global constraints; `CLAUDE.md` imports this file.
2. `docs/architecture.md` — the architecture as built, security decisions and viva study guide. The README's *Project brief* is the short version.
3. `docs/superpowers/plans/` — implementation contracts: the MVP plan (`2026-11-20-devlens-mvp.md`, all tasks done), then one plan per later feature, each with its spec in `docs/superpowers/specs/`. They are records of how features were built; where they mention Render, production moved to Railway (architecture.md §6b). For new work, surface conflicts or interface changes for human agreement before implementing.
4. `chat.md` — historical discussion only; it cannot override approved documents or expand scope.

## Working rules

- Work on one plan task at a time. Before starting, check which tasks are done (`git log`, checked boxes in the plan) and that the task's dependencies are merged.
- TDD: write the task's tests first, watch them fail, then implement.
- Follow the plan's **Global Constraints** — especially: Node runtime only, never store secrets/PII/query arguments, never fabricate source locations, telemetry must never break the instrumented app.
- **Documentation is part of done.** Every exported function/type/component gets a TSDoc comment (what + why). Update the README named in the plan's Documentation map with *How it works*, *Key files* and *Viva questions*. Update `docs/architecture.md` if you change the flow, data model or security model. Every member is examined on this code, so explain it for a student reader.
- Tick the task's checkboxes in the plan when its steps are done.
- Commit and push only when authorized by the human's current request or earlier authorization in this session. Plan commit steps are suggested checkpoints, not permission. Work on a feature branch; merge only with explicit human authorization. Otherwise report changed files, verification and a suggested commit message.
- Integration belongs to every owner: verify each task against its consumers before marking it done. Members 1 and 4 agree span fixtures and graph semantics together; Member 5 coordinates the final run rather than owning all integration fixes.
- Follow the plan directly if its optional workflow skills are unavailable; the repository does not require a particular agent plugin.
- Keep it simple: no new dependencies or abstractions the plan does not call for.
- **Formatting:** Prettier with 100-character lines (`pnpm format`; CI runs `pnpm format:check`). Keep comments within 100 characters too: the viva quiz shows code in 15-line snippets and cuts off long lines. Put a comment on its own line above the code it explains, and say *why*, not what.

## Layout

```
apps/dashboard       Next.js dashboard: accounts, projects, ingest (SDK + OpenTelemetry), trace list,
                     explorer, AI export, /docs, public landing and /demo
apps/demo-app        Instrumented sample app with intentional failures
packages/shared      Span schema, traceparent helpers, sanitizer
packages/sdk-node    Server SDK (request/function/Prisma spans)
packages/sdk-browser Browser SDK (tracked actions, error capture)
packages/mcp         Read-only MCP server for AI coding agents
e2e/                 Playwright end-to-end tests
docs/                Architecture guide, viva quiz guide, plans and specs
```

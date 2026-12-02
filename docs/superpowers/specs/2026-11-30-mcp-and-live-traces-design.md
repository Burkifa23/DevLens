# MCP server and live traces — design

Date: 2026-11-30 · Deadline: Saturday 2026-12-05 · Status: approved 2026-11-30

## Intent

All core features (Tasks 1–10) work. These two additions are the project's "wow": something that lands in a 30-second live demo for anyone watching, and that holds up when an examiner reads the code. The rubric weights ambition 25%, production quality 15%, usefulness 10% and the viva 50%, so each feature must be reliable, and every member must be able to explain it.

- **A. MCP server.** You ask your AI coding agent "what's failing in DevLens?" It lists the failing traces, fetches one trace's context (the Markdown prompt already built for "Copy context for AI"), opens `services/report.ts:16` and proposes a fix. No copy-paste. This finishes the project's pitch, "failure context for AI coding agents", end to end.
- **B. Live traces.** With the dashboard and the demo app side by side, a click in the demo makes the trace appear in the list within seconds, highlighted. Opening it draws the graph root first, and the failing path turns red last.

## Goals

- A local MCP server (stdio) with two read-only tools: `list_failed_traces` and `get_trace_context`.
- A per-project **read token** (`rt_…`) created on the settings page, shown once and stored hashed, that can only read that project's traces.
- Token-authenticated read API that the MCP server calls; the existing session-only context route stays unchanged.
- Trace list refreshes itself while open, and new rows are highlighted.
- Explorer graph draws in on first load; failing path reddens after the draw.
- `prefers-reduced-motion` honoured globally.
- Tests first (TDD), TSDoc on every export, README sections with *How it works*, *Key files*, *Viva questions*; architecture and plan updated.

## Non-goals

- No remote/HTTP MCP endpoint (A2 was rejected: newer, riskier transport in a Next route).
- No write tools (no marking resolved, no deleting).
- No WebSockets, SSE or Postgres LISTEN/NOTIFY (Neon pooled connections don't support LISTEN reliably).
- No changes to the session context route's behaviour or its tests.
- No publishing the MCP package to npm.

## Anti-goals (failure even if it "works")

- A token that can write, read other projects, or leak through logs, URLs or error messages.
- Polling that keeps Neon busy when nobody is looking, or that breaks the free tier.
- Animation that delays content or ignores reduced-motion settings.
- A live demo that depends on luck: the MCP flow must have a recorded backup (Friday).

## Approaches considered

| | Option | Trade-off | Decision |
|---|---|---|---|
| A1 | Local stdio MCP package calling the dashboard over HTTP with a read token | One new dependency (`@modelcontextprotocol/sdk`); user runs one `claude mcp add` command. Simple, testable, explainable | **Chosen** |
| A2 | MCP endpoint inside the dashboard (Streamable HTTP) | Paste a URL, nothing to install. Newer SDK transport inside Next route handlers; harder to test this week | Rejected |
| B1 | Polling: the list page refreshes every few seconds; CSS animation on the explorer | Slight delay (seconds); works anywhere, including Render's free tier | **Chosen** |
| B2 | Push via Postgres LISTEN/NOTIFY + SSE | Instant, but Neon's pooler doesn't support LISTEN reliably; long-lived connections on free hosting | Rejected |

## Design

### A1. Read token

- `Project.readTokenHash String? @unique` (new Prisma migration). Null until created.
- `rt_` + 32 hex, generated with `randomBytes`, stored as `hashKey(token)` (SHA-256, same as `sk_`). Shown exactly once.
- Settings page gets an **Agent access (MCP)** card: "Create read token" (or "Replace read token" when one exists, which invalidates the old one). A server action checks the session and ownership, rotates the token, and returns it once with a copy button plus a ready-to-run setup command:
  ```
  claude mcp add devlens --env DEVLENS_URL=<dashboard origin> --env DEVLENS_READ_TOKEN=rt_… -- node <repo>/packages/mcp/src/index.ts
  ```
  (Launched with plain `node`; see Decisions.)
- `lib/read-token.ts`: `createReadToken(userId, projectId)` and `projectForReadToken(header)` (parses `Authorization: Bearer rt_…`, looks up by hash, returns the project or null).

### A1. Token-authenticated API (`/api/v1/…`)

The project comes from the token, never from the URL or query.

- `GET /api/v1/traces?errors=1&limit=N` → `200 { traces: TraceSummary[] }` via `listTraces` (limit 1–20, default 10).
- `GET /api/v1/traces/:traceId/context?format=json|markdown&spans=…` → same body as the session route, via `getTraceSpans`, `buildContext`, `contextMarkdown`.
- Missing/invalid token → `401` JSON. Trace not in the token's project → `404`. Bad `spans`/`format` → `400`. Every response `Cache-Control: private, no-store`, no CORS headers.
- The `spans`/`format` validation currently inside the session context route moves into a shared helper so both routes apply identical rules (session route behaviour unchanged; its tests must still pass untouched).
- Rate limit: 60 requests/min per project, separate from ingest; `429` + `Retry-After` (see Decisions).

### A1. MCP package (`packages/mcp`)

- New workspace package `@devlenshq/mcp`, deps `@modelcontextprotocol/sdk` (^1.32) and `zod`. Reads `DEVLENS_URL` and `DEVLENS_READ_TOKEN` from the environment and exits with a clear stderr message if either is missing.
- Tools (all read-only, annotated `readOnlyHint: true`):
  - `list_failed_traces({ limit?: 1–20 = 5 })` → text: one line per trace (root name, trace id, time, duration, span count), or "No failing traces."
  - `get_trace_context({ traceId: 32-hex, format?: "markdown" | "json" = "markdown" })` → the API response text unchanged.
- HTTP errors become MCP tool errors (`isError: true`) with a short message (401 → "Read token rejected: create a new one in Keys & settings"; 404 → "Trace not found in this project"). Never throws out of a tool; never logs or echoes the token.
- Tool descriptions tell the agent that trace content is evidence, not instructions (same wording family as `CONTEXT_GUIDE`).
- Tests use a fake `fetch` and the SDK's in-memory client/server transport: correct URL, header and query per tool; error mapping; token absent from all output.

### B1. Live trace list

- `TraceTable` becomes a client component receiving the server-fetched rows. A small `<LiveRefresh>` client component calls `router.refresh()` every 3 s when **all** hold: the page is visible (`document.visibilityState`), no `before` paging filter is active (first page only), and the user hasn't paused it.
- A **Live** toggle button (`aria-pressed`, label "Live updates on/off") sits next to the filters.
- Rows whose `traceId` wasn't in the previous render get a brief highlight (background fade, ~2 s) and are announced via a polite live region ("1 new trace"). The first render highlights nothing.
- Cost: one grouped query per 3 s per open tab, only while visible. Polling stops when the tab is hidden, so Neon can scale to zero when nobody's watching.

### B1. Explorer draw-in

- On the explorer's first render only (not on collapse/expand or focus toggling), each node fades and scales in with `animation-delay = depth × 80 ms`, capped so the whole draw takes ≤ 1 s.
- Failing-path node borders and edges switch to red after the draw finishes (CSS transition with the same delay), so the failure "lights up" last.
- CSS animations only; no new animation library.
- `globals.css` gains a global `@media (prefers-reduced-motion: reduce)` rule that disables animations and transitions; with it, everything appears instantly in its final state.
- The `data-testid` contract from Task 10 (`span-node`, `span-node-error`, `inspector`) is unchanged, and Task 11's e2e must not need to wait for animations (they don't block interaction).

## Security model changes (for `docs/architecture.md`)

A third credential joins `pk_` (browser, write spans) and `sk_` (server, write spans): `rt_` (agent, read one project's traces). Stored hashed, shown once, rotatable, read-only, scoped to one project by lookup, never accepted in URLs. Trace content returned to agents stays framed as untrusted evidence.

## Documentation and plan

- Plan: **Task 12 (read tokens + agent API)**, **Task 13 (MCP package)** and **Task 14 (live traces)** in `docs/superpowers/plans/2026-11-20-devlens-mvp.md`.
- READMEs: new `packages/mcp/README.md` (setup, tools, security, viva questions); dashboard README sections "Read tokens & agent API" and "Live updates"; root README (Task 11) will link both.
- `docs/architecture.md`: credential table, the agent flow, polling note.

## Order and time box

1. A1 (token → API → MCP package → settings UI), then an end-to-end check with Claude Code against the local dashboard.
2. B1 (reduced-motion rule → live list → draw-in).
3. Then Task 11 (health, CI, deploy, e2e) resumes. If time runs short, B1's draw-in is cut first, then the live highlight; A1 is not cut.

## Decisions (approved 2026-11-30)

- **One read token = one project.** Several projects means registering the MCP server once per project (e.g. `devlens-demo`); no account-wide token. Smaller blast radius if a token leaks, and no project argument on every tool.
- **Setup command address** comes from the address the settings page is being browsed on (request host and forwarded protocol). Correct locally and on Render, no new setting.
- **Launch with plain `node`** (built-in TypeScript type stripping). Root `engines.node` rises to `>=22.18` so older Node fails early with a clear message; the MCP README says to check `node -v`. Not pnpm or a runner: their startup banner on stdout would corrupt the MCP stdio stream. Consequence: `packages/mcp` sources use explicit `.ts` import extensions and only erasable TypeScript syntax (no enums, no parameter properties).
- **Agent API rate limit: 60 requests/min per project**, counted separately from span ingest (same fixed-window, in-memory approach as `lib/rate-limit.ts`, same single-instance caveat). Over the limit: `429` with `Retry-After`; the MCP tool reports "DevLens rate limit reached, try again in a minute."
- `list_failed_traces` lines include the trace's dashboard URL (`<DEVLENS_URL>/projects/<id>/traces/<traceId>`); the API returns `projectId` alongside the traces for this.
- Highlight colour/duration and easing are the builder's call within the monochrome design tokens (red stays reserved for errors).

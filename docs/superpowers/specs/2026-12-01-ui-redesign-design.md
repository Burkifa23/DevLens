# UI redesign: lane explorer, walk-through, public demo and onboarding — design

Date: 2026-12-01 · Deadline: Saturday 2026-12-05 · Status: approved 2026-12-01 (Sections 1–3)

Mockup: `.superpowers/brainstorm/62401-1796094041/content/graph-combined.html` (local, untracked).

## Intent

All features work, but the explorer is a plain top-down tree and the landing page is a paragraph and two links. The redesign makes the trace explorer the centrepiece: a visitor should understand in ten seconds that DevLens follows a failure from the click to the database, and an examiner should be able to step through a failure and read why it happened. Two entry paths sit side by side: **Try the demo** (no account) and **Use it on your project** (sign up, create a project, get a first trace).

## Goals, in priority order

| P | Piece | Main files |
|---|---|---|
| P0 | Explorer v2: Browser / Server / Database lanes, labelled edges, rich nodes, arrow-key navigation | `lib/trace-graph.ts`, `components/span-node.tsx`, `components/trace-explorer.tsx` |
| P0 | Explore / Walk through modes, `explainSteps(spans)`, ▶ Replay | new `lib/explain.ts`, new `components/walk-through.tsx` |
| P1 | Public `/demo` page on a bundled sample trace | new `app/demo/page.tsx`, new `lib/demo-trace.ts` |
| P1 | Landing page: hero with autoplay Replay, two CTAs, three "how it works" steps | `app/page.tsx` |
| P1 | "Get your first trace" checklist on a project with no traces | `app/projects/[projectId]/page.tsx`, shared env-snippet component |
| P2 | Restyle projects, trace table, settings, auth to the mockup's tokens | `app/globals.css`, pages (only if time remains) |

## Non-goals

- No new dependencies (React Flow, dagre, lucide, Tailwind already present). dagre may be dropped if the lane layout no longer uses it.
- No AI in the walk-through: every sentence is built from span fields.
- No code excerpts: DevLens stores `file:line`, not source code. The walk-through ends on the `file:line` and the existing validated GitHub link.
- No changes to ingest, the context builder, the export format, the MCP server or auth rules.
- No public access to real traces: `/demo` uses only a bundled fixture.

## Anti-goals (failure even if it "works")

- Breaking the e2e hooks `span-node`, `span-node-error` (exactly one), `inspector`, or the export status line.
- Fabricated labels or locations: an edge with no data gets no label; a span with no source location shows no `file:line` chip.
- Motion that ignores `prefers-reduced-motion` (no autoplay, no pulse, no flowing dash under reduced motion).
- Colour as the only signal (icons, text chips and `aria-label`s keep carrying meaning).

## 1. Explorer v2

### Lane layout (`toFlow` in `lib/trace-graph.ts`)

- Three horizontal lanes, by span kind: **Browser** (`browser`), **Server** (`http`, `function`), **Database** (`database`).
- Columns: tree order, depth-first from the root, siblings by start time. Each visible span takes the next column, so the graph reads left to right as click → request → handler → query.
- Spans that share a lane never overlap (one column each); a lane grows taller only if needed for readability.
- `toFlow(spans, { collapsed, focusFailure })` keeps its signature and node data (`SpanNodeData`), plus a `lane` field. Collapse, focus-failing-path and orphans (drawn as extra roots) behave as before.
- Lane backgrounds and labels are drawn behind the nodes (React Flow viewport layer or `Background` children), so they pan and zoom with the graph.
- `toWaterfall` and the Timeline tab are unchanged.

### Edge labels

Built only from span fields, by a small pure helper (unit-tested):

- Into an `http` span: `method path → httpStatus` from the sanitized attributes, using whichever exist (e.g. `POST /api/register → 409`).
- Into a `database` span: `model.operation` from the attributes, plus the Prisma code on failure (e.g. `DemoUser.create → P2002`). The SDK stores no code attribute; `prismaMessage` prefixes it to `errorMessage` (`"P2002: …"`), so the helper reads it with `/^(P\d{4}):/` and shows nothing if absent.
- Otherwise no label.

Available attributes are fixed by the sanitizer allowlist (`method`, `path`, `httpStatus`, `model`, `operation`, `commitSha`); labels use nothing else.

Failing-path edges are red; outside reduced motion they get a flowing dash.

### Rich node (`components/span-node.tsx`)

- Kind stripe and icon, name, status chip (HTTP status, error code, or `error`).
- `file:line` chip only when the span has a source location.
- Timing bar: the span's start offset and duration as a fraction of the trace.
- Hover tooltip with name, kind, duration, status.
- Keyboard: arrow keys move focus between nodes (left/right along columns, up/down across lanes); Enter selects, Shift+Enter adds to selection; double-click / existing collapse control unchanged.
- Root cause (end of failure path) pulses after the draw-in; static ring under reduced motion.
- Keeps `data-testid="span-node"` / `"span-node-error"` exactly as now.

## 2. Explore / Walk through

- A segmented control **Explore | Walk through** next to Graph / Timeline (Walk through only when the trace failed).
- `explainSteps(spans): Step[]` in `lib/explain.ts`, a pure function over the failure path. Each step has the span id, a title and one or two plain sentences from span fields, e.g. "The browser sent POST /api/register and got 409 back.", "The server ran RegistrationService.registerUser, which failed.", "The database rejected DemoUser.create with P2002 (a unique constraint failed)." A small table maps known Prisma codes to short meanings; unknown codes are shown as-is.
- Walk-through panel (replaces the inspector in this mode): step N of M, sentence, Prev / Next, dots; nodes off the path are dimmed; the current node is highlighted and scrolled into view. The last step shows `file:line` and the GitHub link when one exists.
- **▶ Replay**: walk-through on autoplay (~1.6 s per step), stoppable. Under reduced motion Replay does not autoplay; it opens the walk-through at step 1.
- Explore mode: selection, inspector and export exactly as now.

## 3. Public demo, landing, onboarding, restyle

### `/demo`

- `lib/demo-trace.ts`: ~6 `StoredSpan`s modelled on the demo app's duplicate-registration failure (click → `POST /api/register` → `RegistrationService.registerUser` → Prisma `DemoUser.create` → P2002). Fake ids, no secrets, no PII, plausible `file:line`.
- `app/demo/page.tsx` renders `TraceExplorer` with `demo` mode: export buttons replaced by "Sign up to export this for your AI agent"; `sourceLinks` empty (the `file:line` chip still shows).
- Public: `proxy.ts` matches only `/projects/:path*`, so no change is needed. No database access. This is the viva fallback if the database is down.

### Landing page (`/`)

- Hero: headline, **▶ Try the demo** (primary), **Use it on your project →** (outline, to `/signup`), then the demo trace in the lane layout playing Replay once (final state under reduced motion). No entrance fade on the headline (LCP).
- Three short steps: instrument your app → see the failing path → hand it to your agent (copy context or MCP).
- Signed in: "Your projects" replaces the CTAs; log-out stays.

### "Get your first trace" checklist

On a project with no traces and no filters, replacing the current empty state:

1. Env snippet with the public key (extracted from the settings page into a shared component, used by both).
2. Install and init snippets for `@devlenshq/sdk-browser` and `@devlenshq/sdk-node`.
3. "Waiting for your first trace…" with the existing `LiveRefresh`; the normal list renders once a trace exists.

### Restyle (P2)

Projects, trace table, settings and auth adopt the mockup's tokens (lane colours, chips, cards), defined in `app/globals.css` for light and dark. Only after P0–P1 are done and green.

## Testing

- Unit (Vitest): lane assignment and columns, overlap-free positions, edge labels (with and without data), `explainSteps` (normal failure, unknown error code, no failure, orphans), demo fixture passes the shared span schema.
- Keyboard navigation logic is a pure `neighbour()` function, unit-tested. Vitest runs in `node` with no DOM library and no new dependencies are allowed, so UI behaviour (arrow keys, walk-through Prev/Next and last-step link, Replay, demo mode hiding export) is tested in Playwright.
- e2e (Playwright): existing suite green; new test that `/demo` loads signed out, shows one `span-node-error`, and walks to the last step.

## Documentation

- Dashboard README: *How it works* (lanes, walk-through, demo), *Key files*, *Viva questions* (e.g. "Why is the walk-through not AI-generated?", "Why can `/demo` be public safely?").
- `docs/architecture.md`: the public `/demo` route and bundled fixture, the onboarding flow.
- TSDoc on every new export.

## Process

Work on `feat/ui-redesign`; TDD per piece; P0 first. A teammate inspects `developer` before it is merged to `main`; then deploy once to Render on a new Neon branch (e.g. `live`).

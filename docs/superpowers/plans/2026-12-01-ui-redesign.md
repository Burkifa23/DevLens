# UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the trace explorer into a lane graph with a plain-language walk-through, and add a public `/demo`, a two-path landing page and a first-trace checklist.

**Architecture:** All new logic is pure functions over `StoredSpan[]` in `apps/dashboard/lib/` (labels, lane layout, keyboard neighbours, walk-through steps), unit-tested with Vitest. React components only render those results. `/demo` and the landing hero reuse the same explorer pieces on a bundled sample trace, so they need no login and no database.

**Tech Stack:** Next.js 16 (App Router), React 19, `@xyflow/react` 13, Tailwind 4, Vitest 3, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-ui-redesign-design.md`

## Global Constraints

- No new dependencies. `@dagrejs/dagre` is removed from `apps/dashboard/package.json` once Task 2 leaves it unused.
- Vitest runs in `node` with no DOM library: test behaviour through pure functions in `lib/`; test UI through Playwright (`e2e/`). Do not add jsdom or testing-library.
- Keep e2e hooks: `data-testid="span-node"`, exactly one `data-testid="span-node-error"`, `data-testid="inspector"`, button names "Copy context for AI" / "Download JSON", the export `role="status"` line.
- Never fabricate: labels, chips and sentences use only span fields; the attributes available are the sanitizer allowlist `method`, `path`, `httpStatus`, `model`, `operation`, `commitSha`. Missing data → no label/chip, never a guess. No code excerpts.
- Prisma code is read from `errorMessage` with `/^(P\d{4}):/` (the SDK's `prismaMessage` format `"<code>: <reason>"`).
- Motion honours `prefers-reduced-motion`: the global CSS rule in `app/globals.css` already zeroes animations; JS-driven motion (Replay autoplay, hero autoplay) must check `matchMedia("(prefers-reduced-motion: reduce)")` itself.
- No changes to ingest, `lib/context.ts`, the context route, the MCP server or auth rules. `proxy.ts` matcher stays `["/projects/:path*"]`.
- Documentation is part of done: TSDoc (what + why) on every export; each task updates its `apps/dashboard/README.md` section (*How it works*, *Key files*, *Viva questions*).
- Commands run from the repo root with `npx pnpm` (see dev-environment notes): unit tests `npx pnpm --filter dashboard exec vitest run <file>`; typecheck `npx pnpm --filter dashboard typecheck`; lint `npx pnpm --filter dashboard lint`; e2e `npx pnpm e2e`.
- Work on `feat/ui-redesign`. Commit at each task's commit step only if the human has authorized commits in the session; otherwise report files and a suggested message. No Claude attribution in commits.

## Review Focus

1. **Server-only and orphan traces** (no browser span, or a span whose parent is missing): the lane graph still draws every span once, the Browser lane is simply empty, nothing overlaps. → Task 2 test `server-only trace draws in Server/Database lanes only`.
2. **A trace with no failure** opened in the explorer: Walk through is unavailable, Explore works as before, `explainSteps` returns `[]`. → Task 3 test `no failure gives no steps`; Task 5 hides the mode switch.
3. **Non-Prisma errors** (network failure, thrown JS error, error with no message): the chip says `error`, the sentence uses `errorMessage` when present and otherwise says only that it failed. → Task 1 and Task 3 tests on `networkFailTrace` and a message-less error.
4. **Leaving Walk through mid-Replay or navigating away**: the autoplay timer stops; no state updates after unmount. → Task 5 uses one `useEffect` cleanup; checked in its e2e step.
5. **Large traces (>50 spans, collapsed subtrees)**: column count follows *visible* spans, so collapsing shortens the graph instead of leaving gaps. → Task 2 test `collapsed descendants take no columns`.

---

### Task 1: Span labels

**Files:**
- Create: `apps/dashboard/lib/span-labels.ts`
- Test: `apps/dashboard/test/span-labels.test.ts`

**Interfaces:**
- Consumes: `StoredSpan` from `@devlenshq/shared`; fixtures `registrationTrace`, `networkFailTrace` from `test/fixtures/traces.ts`.
- Produces:
  - `prismaCode(message: string | undefined): string | null`
  - `statusChip(span: StoredSpan): string | null` — `String(httpStatus)` if that attribute is a number; else the Prisma code; else `"error"` if `status === "error"`; else `null`.
  - `edgeLabel(target: StoredSpan): string | null` — `"<method> <path> → <httpStatus>"` when `method` and `path` exist (`→ <status>` part only when `httpStatus` exists); `"<model>.<operation>"` when both exist, plus `" → <code>"` when `prismaCode` finds one; else `null`.
  - `PRISMA_MEANINGS: Record<string, string>` — `P2002: "a unique constraint failed"`, `P2003: "a foreign key constraint failed"`, `P2025: "a record it needed was not found"`.

- [x] **Step 1: Write the failing tests** in `test/span-labels.test.ts`:

```ts
const [click, fetchSpan, http, fn, db] = registrationTrace;
test("prismaCode reads the SDK's '<code>: <reason>' prefix", () => {
  expect(prismaCode(db.errorMessage)).toBe("P2002");
  expect(prismaCode("TypeError: x is undefined")).toBeNull();
  expect(prismaCode(undefined)).toBeNull();
});
test("statusChip prefers httpStatus, then Prisma code, then 'error'", () => {
  expect(statusChip(http)).toBe("409");
  expect(statusChip(db)).toBe("P2002");
  expect(statusChip(fn)).toBe("P2002");
  expect(statusChip({ ...click, status: "error", errorMessage: undefined })).toBe("error");
  expect(statusChip({ ...click, status: "ok" })).toBeNull();
});
test("edgeLabel uses only real attributes", () => {
  expect(edgeLabel(fetchSpan)).toBe("POST /api/register → 409");
  expect(edgeLabel(db)).toBe("DemoUser.create → P2002");
  expect(edgeLabel({ ...db, status: "ok", errorMessage: undefined })).toBe("DemoUser.create");
  expect(edgeLabel({ ...http, attributes: { method: "POST", path: "/x" } })).toBe("POST /x");
  expect(edgeLabel(fn)).toBeNull();
});
test("a network failure gets an 'error' chip and no invented status", () => {
  const fetchFailed = networkFailTrace[1]; // "TypeError: Failed to fetch", no httpStatus
  expect(statusChip(fetchFailed)).toBe("error");
  expect(edgeLabel(fetchFailed)).toBe("POST /api/register");
});
```

- [x] **Step 2: Run** `npx pnpm --filter dashboard exec vitest run test/span-labels.test.ts` — Expected: FAIL (module not found).
- [x] **Step 3: Implement** the four exports in `lib/span-labels.ts` with TSDoc (why: one place decides what text a span may show, so nothing is invented).
- [x] **Step 4: Run** the same command — Expected: PASS.
- [x] **Step 5: Commit** — `git add apps/dashboard/lib/span-labels.ts apps/dashboard/test/span-labels.test.ts && git commit -m "feat(explorer): span label helpers built only from span fields"`

---

### Task 2: Lane layout and keyboard neighbours

**Files:**
- Modify: `apps/dashboard/lib/trace-graph.ts` (`SpanNodeData`, `NODE_HEIGHT`, `toFlow`; remove the dagre import)
- Modify: `apps/dashboard/package.json` (remove `@dagrejs/dagre`), then `npx pnpm install` to update `pnpm-lock.yaml`
- Modify: `apps/dashboard/test/trace-graph.test.ts` (replace test "nodes are laid out top to bottom at 240x64")
- Modify: `apps/dashboard/README.md` § Trace graph (Task 9)

**Interfaces:**
- Consumes: existing `buildTree`, `walk`, `failurePath`, `deepestFirst` in `trace-graph.ts`.
- Produces:
  - `type Lane = "browser" | "server" | "database"`; `LANES: readonly Lane[] = ["browser", "server", "database"]`; `laneOf(kind: SpanKind): Lane` (`http`/`function` → `server`).
  - Constants: `NODE_WIDTH = 240`, `NODE_HEIGHT = 88`, `COLUMN_GAP = 56`, `LANE_HEIGHT = 136`. Node position: `x = column * (NODE_WIDTH + COLUMN_GAP)`, `y = laneIndex * LANE_HEIGHT + (LANE_HEIGHT - NODE_HEIGHT) / 2`.
  - `SpanNodeData` gains `lane: Lane`, `column: number`, `offsetPct: number`, `widthPct: number` (same maths and 0.5 minimum as `toWaterfall`; extract a shared private helper rather than duplicating it).
  - `toFlow(spans, { collapsed, focusFailure })` — same signature; columns are the index in `walk` order over **visible** spans (after collapse and focus filtering). Edges unchanged in shape.
  - `neighbour(nodes: Node<SpanNodeData>[], fromId: string, key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown"): string | null` — Left/Right: the node in the previous/next column; Up/Down: in the lane above/below, the node with the smallest `|column − from.column|` (ties → lower column); `null` at an edge.

- [x] **Step 1: Write the failing tests** (replace the dagre layout test; keep every other existing test unchanged):

```ts
test("lanes follow span kind and columns follow tree order", () => {
  const { nodes } = toFlow(registrationTrace, { collapsed: new Set(), focusFailure: false });
  expect(nodes.map((n) => [n.data.lane, n.data.column])).toEqual([
    ["browser", 0], ["browser", 1], ["server", 2], ["server", 3], ["database", 4],
  ]);
  expect(nodes[4].position).toEqual({ x: 4 * (NODE_WIDTH + COLUMN_GAP), y: 2 * LANE_HEIGHT + (LANE_HEIGHT - NODE_HEIGHT) / 2 });
});
test("server-only trace draws in Server/Database lanes only", () => {
  const { nodes } = toFlow(serverOnlyTrace, { collapsed: new Set(), focusFailure: false });
  expect(nodes.every((n) => n.data.lane !== "browser")).toBe(true);
  expect(new Set(nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(nodes.length); // no overlap
});
test("collapsed descendants take no columns", () => {
  const { nodes } = toFlow(registrationTrace, { collapsed: new Set([registrationTrace[2].id]), focusFailure: false });
  expect(nodes.map((n) => n.data.column)).toEqual([0, 1, 2]);
});
test("orphans keep a column and no position is shared", () => {
  const { nodes } = toFlow(serverOnlyTrace, { collapsed: new Set(), focusFailure: false });
  expect(nodes.map((n) => n.data.column)).toEqual([0, 1, 2]);
  expect(nodes[0].data.orphan).toBe(true);
});
test("timing fractions match the waterfall", () => {
  const { nodes } = toFlow(registrationTrace, { collapsed: new Set(), focusFailure: false });
  const rows = toWaterfall(registrationTrace);
  for (const n of nodes) {
    const row = rows.find((r) => r.span.id === n.id)!;
    expect([n.data.offsetPct, n.data.widthPct]).toEqual([row.offsetPct, row.widthPct]);
  }
});
test("neighbour moves by column and across lanes", () => {
  const { nodes } = toFlow(registrationTrace, { collapsed: new Set(), focusFailure: false });
  const ids = nodes.map((n) => n.id);
  expect(neighbour(nodes, ids[1], "ArrowRight")).toBe(ids[2]);
  expect(neighbour(nodes, ids[0], "ArrowLeft")).toBeNull();
  expect(neighbour(nodes, ids[1], "ArrowDown")).toBe(ids[2]); // nearest server node
  expect(neighbour(nodes, ids[4], "ArrowDown")).toBeNull();
  expect(neighbour(nodes, ids[4], "ArrowUp")).toBe(ids[3]);
});
```

- [x] **Step 2: Run** `npx pnpm --filter dashboard exec vitest run test/trace-graph.test.ts` — Expected: the new tests FAIL; existing behaviour tests still PASS.
- [x] **Step 3: Implement** the lane layout, `laneOf`, `neighbour`, the new `SpanNodeData` fields; remove dagre from the file and `package.json`; run `npx pnpm install`.
- [x] **Step 4: Run** the test file, then `npx pnpm --filter dashboard typecheck` — Expected: PASS. (Typecheck may flag `span-node.tsx` height assumptions; those are Task 4's, so only fix compile errors, not visuals.)
- [x] **Step 5: Update README** § Trace graph: lanes, columns, why tree order instead of dagre; viva question "Why one column per span?" (no overlap by construction, reads left to right).
- [x] **Step 6: Commit** — `git commit -m "feat(explorer): lane layout by span kind, keyboard neighbours; drop dagre"`

---

### Task 3: Walk-through steps

**Files:**
- Create: `apps/dashboard/lib/explain.ts`
- Test: `apps/dashboard/test/explain.test.ts`

**Interfaces:**
- Consumes: `failurePath` (trace-graph), `prismaCode`, `PRISMA_MEANINGS`, `statusChip` (Task 1).
- Produces:
  - `type Step = { spanId: string; title: string; text: string; source?: { file: string; line: number }; rootCause: boolean }`
  - `explainSteps(spans: StoredSpan[]): Step[]` — one step per `failurePath(spans)` span in order; `title = span.name`; `source` = the span's own `source` if any; `rootCause` true only on the last step.

Sentence rules (exact copy; `<x>` = field values):

| Span | `text` |
|---|---|
| `browser`, no `method` | `You triggered "<name>" in the browser.` |
| `browser` with `method`+`path` | `The browser sent <method> <path>` + (` and got <httpStatus> back.` if httpStatus else `.`) |
| `http` | `The server handled <method> <path>` (fallback `<name>`) + (` and answered <httpStatus>.` if httpStatus else `.`) |
| `function` | `The server ran <name>` + (`, which failed.` if error else `.`) |
| `database` | ok: `The database ran <model>.<operation>.` (fallback `<name>`); error with code: `The database rejected <model>.<operation> with <code>` + (` (<meaning>).` if known else `.`) |
| last step, error without a Prisma code, not `function` | append ` It failed with "<errorMessage>".` when `errorMessage` exists, else ` It failed.` |
| last step | then append ` This is where it broke.` |

Earlier steps never get a failure suffix: the chain itself explains them, and repeating "it failed" on every ancestor would read as several errors.

- [x] **Step 1: Write the failing tests:**

```ts
test("duplicate registration reads as five plain steps", () => {
  const steps = explainSteps(registrationTrace);
  expect(steps.map((s) => s.text)).toEqual([
    'You triggered "Submit registration" in the browser.',
    "The browser sent POST /api/register and got 409 back.",
    "The server handled POST /api/register and answered 409.",
    "The server ran RegistrationService.registerUser, which failed.",
    "The database rejected DemoUser.create with P2002 (a unique constraint failed). This is where it broke.",
  ]);
  expect(steps.at(-1)).toMatchObject({ rootCause: true, source: { file: "apps/demo-app/services/registration.ts", line: 14 } });
  expect(steps.filter((s) => s.rootCause)).toHaveLength(1);
});
test("no failure gives no steps", () => expect(explainSteps(okTrace)).toEqual([]));
test("an unknown Prisma code is shown as-is", () => {
  const t = registrationTrace.map((s, i) => (i === 4 ? { ...s, errorMessage: "P2999: odd" } : s));
  expect(explainSteps(t).at(-1)!.text).toBe("The database rejected DemoUser.create with P2999. This is where it broke.");
});
test("a non-Prisma error quotes its message, or says only that it failed", () => {
  expect(explainSteps(networkFailTrace).map((s) => s.text)).toEqual([
    'You triggered "Submit registration" in the browser.',
    'The browser sent POST /api/register. It failed with "TypeError: Failed to fetch". This is where it broke.',
  ]);
  const silent = networkFailTrace.map((s, i) => (i === 1 ? { ...s, errorMessage: undefined } : s));
  expect(explainSteps(silent).at(-1)!.text).toBe("The browser sent POST /api/register. It failed. This is where it broke.");
});
```

- [x] **Step 2: Run** `npx pnpm --filter dashboard exec vitest run test/explain.test.ts` — Expected: FAIL.
- [x] **Step 3: Implement** `explainSteps` per the table, with TSDoc (why: deterministic, examinable, no AI).
- [x] **Step 4: Run** — Expected: PASS.
- [x] **Step 5: Commit** — `git commit -m "feat(explorer): explainSteps turns the failing path into plain sentences"`

---

### Task 4: Rich nodes, lane bands, edge labels, arrow keys

**Files:**
- Modify: `apps/dashboard/components/span-node.tsx`
- Create: `apps/dashboard/components/lane-band.tsx`
- Modify: `apps/dashboard/components/trace-explorer.tsx`
- Modify: `apps/dashboard/app/globals.css` (keyframes `devlens-root-pulse`, `devlens-flow-dash`)
- Modify: `apps/dashboard/README.md` § Explorer (Task 10)

**Interfaces:**
- Consumes: `toFlow`, `neighbour`, `LANES`, `LANE_HEIGHT`, `NODE_WIDTH`, `COLUMN_GAP` (Task 2); `statusChip`, `edgeLabel` (Task 1).
- Produces:
  - `SpanNodeActions` context gains `focusNode(id: string): void` (moves DOM focus to that node's button) and `walk: { currentId: string | null; stepOf: Map<string, number> } | null` (null in Explore; Task 5 fills it).
  - `LaneBand` node type (`type: "lane"`, data `{ lane: Lane; width: number }`), rendered behind span nodes (`zIndex: -1`, `selectable: false`, no handles), label text `Browser` / `Server` / `Database`. `nodeTypes = { span: SpanNode, lane: LaneBand }`.
  - Explorer builds one band per lane spanning all columns; MiniMap `nodeColor` must ignore lane nodes.

Node content (top to bottom): kind icon + name + status chip (`statusChip`, red style when error) · `file:line` chip only when `span.source` · timing bar (`left: offsetPct%`, `width: widthPct%`). Step badge (number) when `walk` is set and the span has a step. Hover tooltip via `title` with name, kind label, duration, status. Root cause (`span.id === failureSpanId`) gets class running `devlens-root-pulse` after the draw-in (`animation-delay` ≥ `DRAW_IN_MS`); reduced motion leaves a static ring because the global rule zeroes iteration. Edges: `label: edgeLabel(targetSpan) ?? undefined`; failing edges add `strokeDasharray: "6 5"` and `animation: devlens-flow-dash 1s linear infinite` after the draw-in.

Keyboard: node button `onKeyDown` — arrow keys call `neighbour(...)` and `focusNode(result)` (preventDefault; no-op on `null`); Enter/Space keep the existing select / Shift add behaviour.

- [x] **Step 1: Update the existing e2e expectation first** — in `e2e/debug-flow.spec.ts`, after `span-node-error` is visible, add:

```ts
await expect(page.getByText("Database", { exact: true }).first()).toBeVisible(); // lane label
await expect(page.getByTestId("span-node-error")).toContainText("P2002");
await expect(page.getByText("POST /api/register → 409").first()).toBeVisible(); // edge label
await page.getByTestId("span-node").first().focus();
await page.keyboard.press("ArrowRight");
await expect(page.getByTestId("span-node").nth(1)).toBeFocused();
```

- [x] **Step 2: Run** `npx pnpm e2e -- e2e/debug-flow.spec.ts` — Expected: FAIL on the lane label.
- [x] **Step 3: Implement** node, band, edges, keyboard as above. Keep `nodesFocusable={false}`; the button is the focus target.
- [x] **Step 4: Run** `npx pnpm --filter dashboard typecheck && npx pnpm --filter dashboard lint && npx pnpm e2e` — Expected: all e2e specs PASS (including `export.spec.ts`).
- [x] **Step 5: Look at it** with chrome-devtools: open a failing trace in light and dark mode at 1280px and 390px wide; screenshot both. Expected: three labelled lanes, no overlapping nodes, red dashed failing edges, pulsing root cause. Emulate `prefers-reduced-motion: reduce`: no pulse, no moving dash.
- [x] **Step 6: Update README** § Explorer: rich node, lanes, keyboard. Viva question: "How does the arrow-key navigation decide where to go?" (`neighbour`).
- [x] **Step 7: Commit** — `git commit -m "feat(explorer): rich span nodes, lane bands, labelled edges, arrow-key navigation"`

---

### Task 5: Explore / Walk through and Replay

**Files:**
- Create: `apps/dashboard/components/walk-through.tsx`
- Modify: `apps/dashboard/components/trace-explorer.tsx`
- Modify: `apps/dashboard/README.md` § Explorer

**Interfaces:**
- Consumes: `explainSteps`, `Step` (Task 3); `SpanNodeActions.walk` (Task 4).
- Produces:
  - `WalkThrough({ steps, index, onIndex, sourceLinks, playing, onPlayingChange }: { steps: Step[]; index: number; onIndex(i: number): void; sourceLinks: Record<string, string>; playing: boolean; onPlayingChange(p: boolean): void })` — `<aside data-testid="walk-through" aria-label="Walk-through">`: "Step N of M", `title`, `text`, Prev / Next buttons, one dot button per step (`aria-label="Step N"`), and on the last step the `file:line` plus the GitHub link from `sourceLinks[spanId]` when present.
  - `REPLAY_STEP_MS = 1600` exported from `walk-through.tsx`.

Explorer behaviour:
- Segmented control `role="radiogroup" aria-label="Mode"` with `Explore` / `Walk through`, rendered only when `explainSteps(spans).length > 0`. Plus a `▶ Replay` button (`aria-label="Replay"`) next to it.
- Walk through: forces the Graph tab; replaces `SpanInspector` with `WalkThrough`; sets `SpanNodeActions.walk` so off-path nodes get `opacity-25` and the current node a ring; current node is centred with `useReactFlow().setCenter` (inside a child of `<ReactFlow>`, like `RefitOnResize`).
- Replay: switches to Walk through at step 0; if `matchMedia("(prefers-reduced-motion: reduce)").matches`, does not autoplay. Otherwise one `useEffect` keyed on `[playing, index]` sets a `setTimeout(REPLAY_STEP_MS)` to advance, stops at the last step, and clears the timer in its cleanup. Any Prev/Next/dot click or switching to Explore sets `playing=false`.
- Explore: unchanged (selection, inspector, export).

- [x] **Step 1: Write the failing e2e test** — append to `e2e/debug-flow.spec.ts` a test that opens the duplicate-registration trace (reuse the first test's steps via a local helper), then:

```ts
await page.getByRole("radio", { name: "Walk through" }).click();
const panel = page.getByTestId("walk-through");
await expect(panel).toContainText("Step 1 of 5");
await expect(panel).toContainText('You triggered "Submit registration" in the browser.');
await page.getByRole("button", { name: "Step 5", exact: true }).click();
await expect(panel).toContainText("P2002 (a unique constraint failed)");
await expect(panel).toContainText("services/registration.ts"); // real SDK line number may move
await page.getByRole("button", { name: "Replay" }).click();
await expect(panel).toContainText("Step 1 of 5");
await expect(panel).toContainText("Step 2 of 5", { timeout: 3000 });
await page.getByRole("radio", { name: "Explore" }).click();
await expect(page.getByTestId("inspector")).toBeVisible();
```

- [x] **Step 2: Run** `npx pnpm e2e -- e2e/debug-flow.spec.ts` — Expected: FAIL (no "Walk through" radio).
- [x] **Step 3: Implement** `WalkThrough` and the explorer changes.
- [x] **Step 4: Run** `npx pnpm --filter dashboard typecheck && npx pnpm --filter dashboard lint && npx pnpm e2e` — Expected: PASS.
- [x] **Step 5: Check by hand** (chrome-devtools): start Replay, switch to Explore mid-way, and confirm no further step changes and no console errors; with reduced motion emulated, Replay stays on step 1.
- [x] **Step 6: Update README** § Explorer. Viva questions: "Why is the walk-through not AI-generated?"; "How does Replay stop cleanly?" (effect cleanup).
- [x] **Step 7: Commit** — `git commit -m "feat(explorer): Explore / Walk through modes with Replay"`

---

### Task 6: Public `/demo`

**Files:**
- Create: `apps/dashboard/lib/demo-trace.ts`
- Create: `apps/dashboard/app/demo/page.tsx`
- Modify: `apps/dashboard/components/trace-explorer.tsx` (`demo` prop)
- Create: `e2e/demo.spec.ts`
- Test: `apps/dashboard/test/demo-trace.test.ts`
- Modify: `apps/dashboard/README.md` (new § Demo and landing), `docs/architecture.md` (public route + bundled fixture)

**Interfaces:**
- Consumes: `TraceExplorer`; `SpanSchema` from `@devlenshq/shared`.
- Produces:
  - `demoTrace: StoredSpan[]` — the duplicate-registration story with the same names, kinds, attributes and error text as `registrationTrace` in `test/fixtures/traces.ts`, but its own fixed trace id `"de300000000000000000000000000001"` and timestamps. Defined independently (app code must not import from `test/`).
  - `TraceExplorer` gains `demo?: boolean`. When true: no export buttons and no export status line; instead a line "Sign up to export this for your AI agent" with a link to `/signup`; `contextUrl` is unused.
  - `/demo` page: `export const metadata = { title: "Demo" }`; heading "Demo: a duplicate registration"; one sentence explaining it is a sample trace; renders `<TraceExplorer spans={demoTrace} sourceLinks={{}} contextUrl="" demo />`. No `auth()` call and no database import.

- [x] **Step 1: Write the failing unit test** `test/demo-trace.test.ts`:

```ts
test("the demo trace is valid span data with one failing path to the database", () => {
  for (const { ingestSource: _, ...span } of demoTrace) expect(SpanSchema.safeParse(span).success).toBe(true);
  expect(failurePath(demoTrace).at(-1)).toMatchObject({ kind: "database", name: "DemoUser.create" });
  expect(explainSteps(demoTrace)).toHaveLength(5);
});
test("the demo trace holds no email address", () => {
  expect(JSON.stringify(demoTrace)).not.toMatch(/@[\w-]+\./);
});
```

- [x] **Step 2: Write the failing e2e test** `e2e/demo.spec.ts` (signed-out context):

```ts
test("the demo explorer works signed out", async ({ page }) => {
  await page.goto(`${state.dashboard}/demo`);
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByTestId("span-node-error")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Copy context for AI" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Sign up/ })).toBeVisible();
  await page.getByRole("radio", { name: "Walk through" }).click();
  await page.getByRole("button", { name: "Step 5", exact: true }).click();
  await expect(page.getByTestId("walk-through")).toContainText("services/registration.ts:14");
});
```

- [x] **Step 3: Run** `npx pnpm --filter dashboard exec vitest run test/demo-trace.test.ts` and `npx pnpm e2e -- e2e/demo.spec.ts` — Expected: both FAIL.
- [x] **Step 4: Implement** the fixture, the `demo` prop and the page.
- [x] **Step 5: Run** both commands plus `npx pnpm --filter dashboard typecheck` — Expected: PASS.
- [x] **Step 6: Update docs**: README § Demo and landing (viva: "Why can `/demo` be public safely?" — bundled fixture, no DB, no export, proxy only guards `/projects`); `docs/architecture.md` route list and security notes.
- [x] **Step 7: Commit** — `git commit -m "feat(demo): public /demo explorer on a bundled sample trace"`

---

### Task 7: Landing page

**Files:**
- Create: `apps/dashboard/components/trace-preview.tsx`
- Modify: `apps/dashboard/app/page.tsx`
- Modify: `e2e/demo.spec.ts`
- Modify: `apps/dashboard/README.md` § Demo and landing

**Interfaces:**
- Consumes: `demoTrace` (Task 6); `toFlow`, lane constants (Task 2); `SpanNode`, `LaneBand`, `SpanNodeActions` (Task 4); `explainSteps`, `REPLAY_STEP_MS` (Tasks 3, 5).
- Produces: `TracePreview({ spans }: { spans: StoredSpan[] })` — client component; a read-only React Flow (no controls, no minimap, `panOnDrag={false}`, `zoomOnScroll={false}`, nodes not clickable: `SpanNodeActions.select` is a no-op) with lane bands, running the walk-through once on mount (advance every `REPLAY_STEP_MS`, stop on the last step) with the current step's `text` as a caption under the graph (`aria-live="polite"`). Under reduced motion it renders the last step directly.

Page (`app/page.tsx`), signed out:
- `<h1>` "Follow a failure from the click to the database." (no entrance animation).
- Lead sentence: the existing description paragraph.
- Primary link "Try the demo" → `/demo` (`buttonVariants()`), secondary "Use it on your project" → `/signup` (`buttonVariants({ variant: "outline" })`); small "Log in" link in the header row.
- `<TracePreview spans={demoTrace} />`.
- Three steps (`<ol>`): "Instrument your app" (browser + server SDKs), "See the failing path" (lanes, walk-through), "Hand it to your agent" (copy context or MCP).
Signed in: same hero, but the CTAs are "Your projects" → `/projects` and the existing log-out form plus "Signed in as …".

- [x] **Step 1: Write the failing e2e test** in `e2e/demo.spec.ts`:

```ts
test("the landing page offers both paths and previews a failing trace", async ({ page }) => {
  await page.goto(state.dashboard);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Follow a failure from the click to the database.");
  await expect(page.getByRole("link", { name: "Use it on your project" })).toHaveAttribute("href", "/signup");
  await expect(page.getByText("This is where it broke.")).toBeVisible({ timeout: 12_000 });
  await page.getByRole("link", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
});
```

- [x] **Step 2: Run** `npx pnpm e2e -- e2e/demo.spec.ts` — Expected: FAIL on the heading.
- [x] **Step 3: Implement** `TracePreview` and the page.
- [x] **Step 4: Run** typecheck, lint, `npx pnpm e2e` — Expected: PASS (the existing signed-out redirect test in `debug-flow.spec.ts` still passes).
- [x] **Step 5: Look at it** with chrome-devtools at 1280px and 390px, light and dark; run `lighthouse_audit` on `/` — Expected: no horizontal scroll at 390px; accessibility score ≥ 95; LCP element is the `<h1>`, not the graph.
- [x] **Step 6: Update README.** Commit — `git commit -m "feat(landing): two-path hero with an autoplaying failing-trace preview"`

---

### Task 8: "Get your first trace" checklist

**Files:**
- Create: `apps/dashboard/components/setup-snippets.tsx`
- Modify: `apps/dashboard/app/projects/[projectId]/settings/page.tsx` (use the shared env snippet)
- Modify: `apps/dashboard/app/projects/[projectId]/page.tsx` (`EmptyState`)
- Test: `apps/dashboard/test/setup-snippets.test.ts`
- Modify: `apps/dashboard/README.md` § Projects & keys

**Interfaces:**
- Produces (in `setup-snippets.tsx`; the string builders are plain functions so Vitest can test them):
  - `envSnippet(publicKey: string): string` — exactly the three lines the settings page builds today (`NEXT_PUBLIC_DEVLENS_ENDPOINT`, `NEXT_PUBLIC_DEVLENS_KEY`, `DEVLENS_SECRET_KEY`), moved, not changed.
  - `BROWSER_INIT_SNIPPET: string` and `NODE_INIT_SNIPPET: string` — the usage blocks from `packages/sdk-browser/README.md` and `packages/sdk-node/README.md` (`init({...})` with `NEXT_PUBLIC_DEVLENS_ENDPOINT` / `NEXT_PUBLIC_DEVLENS_KEY`; `configure({...})` with `NEXT_PUBLIC_DEVLENS_ENDPOINT` and `DEVLENS_SECRET_KEY`, matching `apps/demo-app/lib/devlens.ts`), plus `withDevLens` and `instrumentPrisma` one-liners.
  - `FirstTraceChecklist({ projectId, publicKey }: { projectId: string; publicKey: string })` — `<ol aria-label="Get your first trace">` with three items: "Add your keys" (env snippet in a `<pre>` with `CopyButton`), "Install the SDKs" (`pnpm add @devlenshq/sdk-browser @devlenshq/sdk-node`, then the two init snippets), "Record a trace" ("Use your app; this page updates by itself when the first trace arrives." — the page's existing `LiveRefresh` does the refreshing).
- `EmptyState` renders `FirstTraceChecklist` when not filtered; the filtered message is unchanged.

- [x] **Step 1: Write the failing unit test** `test/setup-snippets.test.ts`:

```ts
test("env snippet names the public key and never a real secret", () => {
  const s = envSnippet("pk_abc");
  expect(s).toContain('NEXT_PUBLIC_DEVLENS_KEY="pk_abc"');
  expect(s).not.toMatch(/sk_[A-Za-z0-9]{8,}/);
});
test("init snippets use the env names the env snippet defines", () => {
  for (const name of ["NEXT_PUBLIC_DEVLENS_ENDPOINT", "NEXT_PUBLIC_DEVLENS_KEY"]) expect(BROWSER_INIT_SNIPPET).toContain(name);
  for (const name of ["NEXT_PUBLIC_DEVLENS_ENDPOINT", "DEVLENS_SECRET_KEY"]) expect(NODE_INIT_SNIPPET).toContain(name);
});
```

- [x] **Step 2: Run** `npx pnpm --filter dashboard exec vitest run test/setup-snippets.test.ts` — Expected: FAIL.
- [x] **Step 3: Implement**; switch the settings page to `envSnippet`.
- [x] **Step 4: Run** the test, typecheck, lint, and `npx pnpm --filter dashboard exec vitest run` (whole suite, includes the projects tests) — Expected: PASS.
- [x] **Step 5: Check by hand**: sign up a fresh user locally, create a project, see the checklist; run the demo app against that project's keys and confirm the trace list replaces the checklist within a few seconds.
- [x] **Step 6: Update README.** Commit — `git commit -m "feat(projects): first-trace checklist for new projects"`

---

### Task 9 (P2, only if Tasks 1–8 are green): Restyle

**Files:**
- Modify: `apps/dashboard/app/globals.css` (tokens only, light and dark)
- Modify: `apps/dashboard/app/projects/page.tsx`, `app/projects/[projectId]/page.tsx`, `components/trace-table.tsx`, `app/projects/[projectId]/settings/page.tsx`, `app/(auth)/layout.tsx`
- Modify: `apps/dashboard/README.md` § Design tokens

Apply the mockup's surface treatment (card radius 12px, chip style, muted lane-label typography, status chips in the trace table using `statusChip`) through existing tokens and `components/ui/*`; no new components beyond a `Chip` if the table and node would otherwise duplicate classes.

- [x] **Step 1:** Before changing anything, screenshot each page (chrome-devtools, 1280px and 390px, light and dark).
- [x] **Step 2:** Restyle.
- [x] **Step 3: Run** typecheck, lint, `npx pnpm e2e` — Expected: PASS. Screenshot again and compare: no layout breaks, no horizontal scroll at 390px, contrast ≥ 4.5:1 on text (chrome-devtools `lighthouse_audit` accessibility ≥ 95).
- [x] **Step 4: Update README** § Design tokens. Commit — `git commit -m "style: bring projects, traces, settings and auth in line with the explorer"`

---

### Task 10: Final verification and hand-off

**Files:**
- Modify: `docs/superpowers/plans/2026-12-01-ui-redesign.md` (tick boxes)

- [x] **Step 1: Run everything** from the repo root: `npx pnpm typecheck && npx pnpm lint && npx pnpm test && npx pnpm e2e` — Expected: all PASS; paste the summary lines into the hand-off.
- [x] **Step 2:** Run `/code-review` on `feat/ui-redesign` against `developer`; fix confirmed findings.
- [x] **Step 3:** Write the teammate inspection summary (what changed, how to try `/demo` and Walk through, what to check) as the PR description draft for `feat/ui-redesign` → `developer`. Merging and the Render deploy wait for the human.

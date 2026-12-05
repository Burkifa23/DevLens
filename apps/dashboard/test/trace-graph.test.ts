import { describe, expect, test } from "vitest";
import {
  COLUMN_GAP,
  LANE_HEIGHT,
  NODE_HEIGHT,
  NODE_WIDTH,
  defaultCollapsed,
  failurePath,
  neighbour,
  toFlow,
  toWaterfall,
  traceRoot,
} from "../lib/trace-graph";
import {
  cyclicTrace,
  networkFailTrace,
  okTrace,
  registrationTrace,
  serverOnlyTrace,
  syntheticTrace,
} from "./fixtures/traces";

// The plan's Task 9 tests, unchanged.
describe("trace graph (plan tests)", () => {
  test("failure path for duplicate registration", () => {
    expect(failurePath(registrationTrace).map((s) => s.name)).toEqual([
      "Submit registration",
      "fetch POST /api/register",
      "POST /api/register",
      "RegistrationService.registerUser",
      "DemoUser.create",
    ]);
  });

  test("network failure: path ends at the browser fetch span", () => {
    expect(failurePath(networkFailTrace).at(-1)!.name).toBe("fetch POST /api/register");
  });

  test("missing parent becomes an orphan root", () => {
    const { nodes } = toFlow(serverOnlyTrace, { collapsed: new Set(), focusFailure: false });
    expect(nodes.find((n) => n.data.span.kind === "http")!.data.orphan).toBe(true);
  });

  test("large traces collapse successful subtrees", () => {
    const big = syntheticTrace(500, { failingLeaf: true });
    const { nodes } = toFlow(big, { collapsed: defaultCollapsed(big), focusFailure: false });
    expect(nodes.length).toBeLessThan(60);
    expect(nodes.some((n) => n.data.span.status === "error")).toBe(true);
  });

  test("waterfall rows are ordered, offset and never zero-width", () => {
    const rows = toWaterfall(registrationTrace);
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 2, 3, 4]);
    expect(rows[0].offsetPct).toBe(0);
    expect(rows.every((r) => r.widthPct >= 0.5 && r.offsetPct + r.widthPct <= 100.5)).toBe(true);
    expect(toWaterfall(serverOnlyTrace)[0].depth).toBe(0);
  });
});

// Extra edge cases from the plan's contract text and Review Focus.
describe("trace graph (edge cases)", () => {
  test("no error means an empty failure path", () => {
    expect(failurePath(okTrace)).toEqual([]);
    expect(failurePath([])).toEqual([]);
  });

  test("ties between equally deep errors go to the earliest start", () => {
    const [root] = okTrace;
    const late = {
      ...root,
      id: "00000000000000a1",
      parentSpanId: root.id,
      name: "late",
      status: "error" as const,
      startTime: "2026-11-23T10:00:00.050Z",
    };
    const early = {
      ...late,
      id: "00000000000000a2",
      name: "early",
      startTime: "2026-11-23T10:00:00.010Z",
    };
    expect(failurePath([root, late, early]).at(-1)!.name).toBe("early");
  });

  test("cyclic parent claims terminate and every span is drawn once", () => {
    expect(failurePath(cyclicTrace).length).toBeGreaterThan(0);
    const { nodes, edges } = toFlow(cyclicTrace, { collapsed: new Set(), focusFailure: false });
    expect(nodes.map((n) => n.id).sort()).toEqual(cyclicTrace.map((s) => s.id).sort());
    expect(edges.length).toBeLessThan(nodes.length); // a forest has fewer edges than nodes
    expect(toWaterfall(cyclicTrace)).toHaveLength(cyclicTrace.length);
    expect(defaultCollapsed(cyclicTrace).size).toBe(0);
  });

  test("small traces start fully expanded", () => {
    expect(defaultCollapsed(registrationTrace).size).toBe(0);
    expect(defaultCollapsed(syntheticTrace(50, { failingLeaf: false })).size).toBe(0);
  });

  test("large traces keep the failing branch expanded", () => {
    const big = syntheticTrace(500, { failingLeaf: true });
    const collapsed = defaultCollapsed(big);
    for (const span of failurePath(big)) expect(collapsed.has(span.id)).toBe(false);
  });

  test("a collapsed span hides its descendants and counts them", () => {
    const { nodes, edges } = toFlow(registrationTrace, {
      collapsed: new Set([registrationTrace[2].id]),
      focusFailure: false,
    });
    expect(nodes.map((n) => n.data.span.name)).toEqual([
      "Submit registration",
      "fetch POST /api/register",
      "POST /api/register",
    ]);
    expect(nodes[2].data.hiddenChildren).toBe(2);
    expect(edges).toHaveLength(2);
  });

  test("focusFailure keeps only the failing path and marks it", () => {
    const big = syntheticTrace(100, { failingLeaf: true });
    const { nodes } = toFlow(big, { collapsed: new Set(), focusFailure: true });
    expect(nodes.map((n) => n.id)).toEqual(failurePath(big).map((s) => s.id));
    expect(nodes.every((n) => n.data.onFailurePath)).toBe(true);
  });

  test("focusFailure on a trace with no error shows everything", () => {
    expect(toFlow(okTrace, { collapsed: new Set(), focusFailure: true }).nodes).toHaveLength(
      okTrace.length,
    );
  });

  test("edges link each visible span to its parent, at the lane node size", () => {
    const { nodes, edges } = toFlow(registrationTrace, {
      collapsed: new Set(),
      focusFailure: false,
    });
    expect(edges.map((e) => [e.source, e.target])).toEqual(
      registrationTrace.slice(1).map((s) => [s.parentSpanId, s.id]),
    );
    expect(
      nodes.every((n) => n.type === "span" && n.width === NODE_WIDTH && n.height === NODE_HEIGHT),
    ).toBe(true);
  });

  test("lanes follow span kind; a step into another lane sits under its parent, so the path is compact", () => {
    const { nodes } = toFlow(registrationTrace, { collapsed: new Set(), focusFailure: false });
    // click → fetch (browser), the request drops under the fetch, the query under the function.
    expect(nodes.map((n) => [n.data.lane, n.data.column])).toEqual([
      ["browser", 0],
      ["browser", 1],
      ["server", 1],
      ["server", 2],
      ["database", 2],
    ]);
    // Reading order, for the arrow keys.
    expect(nodes.map((n) => n.data.order)).toEqual([0, 1, 2, 3, 4]);
    expect(nodes[4].position).toEqual({
      x: 2 * (NODE_WIDTH + COLUMN_GAP),
      y: 2 * LANE_HEIGHT + (LANE_HEIGHT - NODE_HEIGHT) / 2,
    });
    // No overlap.
    expect(new Set(nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(nodes.length);
  });

  test("an edge into another lane runs straight down from the parent; one in the same lane runs right", () => {
    const { edges } = toFlow(registrationTrace, { collapsed: new Set(), focusFailure: false });
    const handles = edges.map((e) => [e.sourceHandle, e.targetHandle]);
    expect(handles).toEqual([
      ["right", "left"], // click → fetch, both in Browser
      ["bottom", "top"], // fetch → request, Browser down to Server
      ["right", "left"], // request → function, both in Server
      ["bottom", "top"], // function → query, Server down to Database
    ]);
  });

  test("server-only trace draws in Server/Database lanes only", () => {
    const { nodes } = toFlow(serverOnlyTrace, { collapsed: new Set(), focusFailure: false });
    expect(nodes.every((n) => n.data.lane !== "browser")).toBe(true);
    // No overlap.
    expect(new Set(nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(nodes.length);
  });

  test("collapsed descendants take no columns", () => {
    const { nodes } = toFlow(registrationTrace, {
      collapsed: new Set([registrationTrace[2].id]),
      focusFailure: false,
    });
    expect(nodes.map((n) => n.data.column)).toEqual([0, 1, 1]);
  });

  test("orphans keep a column and no position is shared", () => {
    const { nodes } = toFlow(serverOnlyTrace, { collapsed: new Set(), focusFailure: false });
    expect(new Set(nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(nodes.length);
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

  test("neighbour: left/right follow reading order, up/down move between lanes", () => {
    const { nodes } = toFlow(registrationTrace, { collapsed: new Set(), focusFailure: false });
    const ids = nodes.map((n) => n.id);
    expect(neighbour(nodes, ids[1], "ArrowRight")).toBe(ids[2]);
    expect(neighbour(nodes, ids[2], "ArrowLeft")).toBe(ids[1]);
    expect(neighbour(nodes, ids[0], "ArrowLeft")).toBeNull();
    expect(neighbour(nodes, ids[1], "ArrowDown")).toBe(ids[2]); // nearest server node
    expect(neighbour(nodes, ids[4], "ArrowDown")).toBeNull();
    expect(neighbour(nodes, ids[4], "ArrowUp")).toBe(ids[3]);
  });

  test("a zero-length trace still gives visible bars", () => {
    const flat = registrationTrace.map((s) => ({
      ...s,
      startTime: registrationTrace[0].startTime,
      durationMs: 0,
    }));
    expect(toWaterfall(flat).every((r) => r.offsetPct === 0 && r.widthPct === 0.5)).toBe(true);
  });
});

describe("traceRoot", () => {
  test("a parentless span wins a start-time tie, even when a child's id sorts first", () => {
    // Browser roots and their first fetch usually start in the same millisecond.
    const [root, fetch] = registrationTrace;
    const tied = [
      {
        ...fetch!,
        id: "0000000000000001",
        parentSpanId: "ffffffffffffffff",
        startTime: root!.startTime,
      },
      { ...root!, id: "ffffffffffffffff" },
    ];
    expect(traceRoot(tied).name).toBe("Submit registration");
  });

  test("with no parentless span (server-only trace), the earliest span is the root", () => {
    expect(traceRoot(serverOnlyTrace).name).toBe("POST /api/register");
  });
});

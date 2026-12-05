import { expect, test } from "vitest";
import { newTraceIds, propagation, shouldPoll } from "@/lib/live";

test("polls only on a visible, unpaused first page", () => {
  expect(shouldPoll({ visible: true, firstPage: true, paused: false })).toBe(true);
  for (const s of [
    { visible: false, firstPage: true, paused: false },
    { visible: true, firstPage: false, paused: false },
    { visible: true, firstPage: true, paused: true },
  ])
    expect(shouldPoll(s)).toBe(false);
});

test("first render highlights nothing; later renders highlight only unseen ids", () => {
  expect(newTraceIds(null, ["a", "b"])).toEqual(new Set());
  expect(newTraceIds(["a", "b"], ["c", "a", "b"])).toEqual(new Set(["c"]));
});

// The demo's failing path: click → fetch → POST → service → DemoUser.create (depths 0–4).
const PATH = ["click", "fetch", "post", "service", "db"];
const DEPTHS = new Map(PATH.map((id, i) => [id, i]));

test("the request goes down: each step appears after the one that called it, its line drawing just before it", () => {
  const p = propagation(DEPTHS, PATH, "hero");
  expect(PATH.map((id) => p.appear.get(id))).toEqual([0, 200, 400, 600, 800]);
  for (const id of PATH.slice(1)) {
    // The line arrives, then the card.
    expect(p.lineAt.get(id)! + p.lineMs).toBeLessThanOrEqual(p.appear.get(id)!);
    // After its caller appeared.
    expect(p.lineAt.get(id)!).toBeGreaterThan(p.appear.get(PATH[PATH.indexOf(id) - 1])!);
  }
});

test("the failure comes back up: the root cause turns red first, then each step back to the click", () => {
  const p = propagation(DEPTHS, PATH, "hero");
  expect(p.fail.get("db")).toBe(1000); // once the request has reached the database
  expect(PATH.map((id) => p.fail.get(id))).toEqual([1400, 1300, 1200, 1100, 1000]);
  expect(p.totalMs).toBe(1600);
});

test("the dashboard plays the same story at twice the pace", () => {
  const p = propagation(DEPTHS, PATH, "dashboard");
  expect(PATH.map((id) => p.appear.get(id))).toEqual([0, 100, 200, 300, 400]);
  expect(p.fail.get("db")).toBe(500);
  expect(p.fail.get("click")).toBe(700);
  expect(p.totalMs).toBe(800);
});

test("a successful trace only draws forward; a deep one fits the same time budget", () => {
  const ok = propagation(DEPTHS, [], "dashboard");
  expect(ok.fail.size).toBe(0);
  expect(ok.totalMs).toBeLessThanOrEqual(800);
  const deep = new Map(Array.from({ length: 40 }, (_, i) => [`s${i}`, i]));
  const path = [...deep.keys()];
  expect(propagation(deep, path, "dashboard").totalMs).toBeLessThanOrEqual(800);
  expect(propagation(deep, path, "hero").totalMs).toBeLessThanOrEqual(1600);
});

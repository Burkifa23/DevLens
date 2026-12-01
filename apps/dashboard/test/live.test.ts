import { expect, test } from "vitest";
import { drawDelayMs, newTraceIds, shouldPoll } from "@/lib/live";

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

test("draw delays grow with depth and cap at 800 ms", () => {
  expect([0, 1, 5, 10, 50].map(drawDelayMs)).toEqual([0, 80, 400, 800, 800]);
});

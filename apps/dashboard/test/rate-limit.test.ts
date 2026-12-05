import { expect, test } from "vitest";
import {
  AGENT_REQUESTS_PER_MINUTE,
  allowAgentRequest,
  allowSpans,
  SPANS_PER_MINUTE,
  trackedProjects,
} from "@/lib/rate-limit";

const T0 = 1_000_000;

test("allows up to the limit per project per minute, then blocks", () => {
  expect(allowSpans("p1", SPANS_PER_MINUTE, T0)).toBe(true);
  expect(allowSpans("p1", 1, T0 + 1000)).toBe(false);
  expect(allowSpans("p2", 1, T0 + 1000)).toBe(true); // other projects are unaffected
});

test("a rejected batch is not counted", () => {
  expect(allowSpans("p3", 500, T0)).toBe(true);
  expect(allowSpans("p3", 200, T0)).toBe(false);
  expect(allowSpans("p3", 100, T0)).toBe(true);
});

test("the window resets after 60 seconds", () => {
  expect(allowSpans("p4", SPANS_PER_MINUTE, T0)).toBe(true);
  expect(allowSpans("p4", 1, T0 + 59_999)).toBe(false);
  expect(allowSpans("p4", 1, T0 + 60_000)).toBe(true);
});

test("idle projects are forgotten, so the map cannot grow forever", () => {
  allowSpans("idle-a", 1, T0);
  allowSpans("idle-b", 1, T0);
  const before = trackedProjects();
  allowSpans("busy", 1, T0 + 5 * 60_000); // a later call sweeps expired windows
  expect(trackedProjects()).toBeLessThan(before);
  expect(trackedProjects()).toBe(1);
});

test("agent requests: 60 per project per minute, then a Retry-After", () => {
  for (let i = 0; i < AGENT_REQUESTS_PER_MINUTE; i++)
    expect(allowAgentRequest("a1", T0 + i)).toEqual({ ok: true });
  expect(allowAgentRequest("a1", T0 + 15_000)).toEqual({ ok: false, retryAfterSeconds: 45 });
  // Other projects are unaffected.
  expect(allowAgentRequest("a2", T0 + 15_000)).toEqual({ ok: true });
  expect(allowAgentRequest("a1", T0 + 60_000)).toEqual({ ok: true }); // new window
});

test("agent requests have their own budget", () => {
  for (let i = 0; i < AGENT_REQUESTS_PER_MINUTE; i++) allowAgentRequest("shared", T0);
  expect(allowSpans("shared", SPANS_PER_MINUTE, T0)).toBe(true);
  expect(allowAgentRequest("shared2", T0)).toEqual({ ok: true });
  allowSpans("shared2", SPANS_PER_MINUTE, T0);
  expect(allowAgentRequest("shared2", T0)).toEqual({ ok: true });
});

test("idle agent-request windows are forgotten too", () => {
  // Later than every window above, so earlier tests' entries are swept.
  const start = T0 + 100 * 60_000;
  allowAgentRequest("idle-agent", start);
  allowSpans("idle-spans", 1, start);
  expect(trackedProjects()).toBeGreaterThanOrEqual(2);
  allowSpans("busy-later", 1, start + 5 * 60_000);
  expect(trackedProjects()).toBe(1); // both maps swept: only the new ingest window is left
});

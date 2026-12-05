import { expect, test } from "vitest";
import { replayAutoplays, nextReplayStep } from "@/components/walk-through";

test("Replay only autoplays when there is a next step to move to, and motion is allowed", () => {
  expect(replayAutoplays(5, false)).toBe(true);
  // A one-step path has nowhere to go: never stuck on "Stop".
  expect(replayAutoplays(1, false)).toBe(false);
  expect(replayAutoplays(5, true)).toBe(false); // reduced motion: no autoplay
});

test("nextReplayStep: steps forward, stops at the root cause, or loops back to step 1", () => {
  expect(nextReplayStep(0, 5, false)).toEqual({ index: 1, playing: true });
  // Reached the root cause: done.
  expect(nextReplayStep(3, 5, false)).toEqual({ index: 4, playing: false });
  expect(nextReplayStep(4, 5, false)).toBeNull(); // already at the end, nothing to do
  expect(nextReplayStep(3, 5, true)).toEqual({ index: 4, playing: true });
  // Loop: back to the click.
  expect(nextReplayStep(4, 5, true)).toEqual({ index: 0, playing: true });
  expect(nextReplayStep(0, 1, true)).toBeNull(); // a one-step path has nothing to loop
});

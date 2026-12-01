import { expect, test } from "vitest";
import { replayAutoplays } from "@/components/walk-through";

test("Replay only autoplays when there is a next step to move to, and motion is allowed", () => {
  expect(replayAutoplays(5, false)).toBe(true);
  expect(replayAutoplays(1, false)).toBe(false); // a one-step path has nowhere to go: never stuck on "Stop"
  expect(replayAutoplays(5, true)).toBe(false); // reduced motion: no autoplay
});

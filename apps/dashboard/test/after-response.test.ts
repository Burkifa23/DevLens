/**
 * afterResponse (lib/after-response.ts): account emails go out after the response, so sign-up
 * and Forgot password answer at once and take the same time whether or not an account exists.
 */
import { expect, test, vi } from "vitest";
import { afterResponse } from "@/lib/after-response";

test("in a request, the task is handed to the scheduler and doesn't hold up the caller", async () => {
  let scheduled: (() => Promise<unknown>) | undefined;
  const task = vi.fn(async () => {});
  await afterResponse(task, (fn) => {
    scheduled = fn;
  });
  expect(task).not.toHaveBeenCalled(); // the caller has already answered
  await scheduled!();
  expect(task).toHaveBeenCalledTimes(1);
});

test("outside a request (tests, scripts), the task simply runs now", async () => {
  const task = vi.fn(async () => {});
  await afterResponse(task, () => {
    throw new Error("`after` was called outside a request scope");
  });
  expect(task).toHaveBeenCalledTimes(1);
});

test("a failing task never reaches the user, and logs nothing personal", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  let scheduled: (() => Promise<unknown>) | undefined;
  await afterResponse(
    async () => {
      throw new Error("db down for you@example.com");
    },
    (fn) => {
      scheduled = fn;
    },
  );
  await expect(scheduled!()).resolves.toBeUndefined();
  expect(JSON.stringify(error.mock.calls)).not.toContain("you@example.com");
  error.mockRestore();
});

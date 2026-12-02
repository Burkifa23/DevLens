import { after } from "next/server";

/**
 * Runs `task` (sending an account email) after the response has gone to the browser, using
 * Next's `after()`. Two reasons:
 * - Sign-up and Forgot password answer at once instead of waiting for Resend.
 * - Forgot password takes the same time for every address, so its speed can't reveal whether
 *   an account exists.
 *
 * Outside a request (unit tests, scripts) `after()` throws, so the task just runs now.
 * A failure is logged without its message, which could contain an address, and never reaches
 * the user.
 */
export async function afterResponse(
  task: () => Promise<unknown>,
  schedule: (fn: () => Promise<unknown>) => void = after,
): Promise<void> {
  const safe = () =>
    task().catch((e: unknown) => {
      console.error(`[email] background send failed: ${e instanceof Error ? e.name : "error"}`);
    });
  try {
    schedule(safe);
  } catch {
    await safe();
  }
}

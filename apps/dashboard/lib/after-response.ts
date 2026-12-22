import { after } from "next/server";

/**
 * Runs `task` (sending an email) after the response has been sent. Forgot password then takes the
 * same time for every address, so its speed can't reveal who has an account.
 *
 * Outside a request (tests, scripts) `after()` throws, so the task runs now. Failures are logged
 * without their message, which could contain an address.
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

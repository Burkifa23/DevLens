import { cache } from "react";
import { prisma } from "@/lib/db";

/**
 * Sessions are signed cookies (JWTs), which a server can't delete. So each cookie carries the
 * user's `sessionVersion` from when they logged in, and every request checks it is still the
 * current one. "Log out everywhere" bumps the number, and every older cookie stops working.
 */

/**
 * Whether a session cookie for `userId` carrying `version` is still valid (false for a deleted
 * user).
 *
 * Wrapped in React's `cache`, so one page render asks the database once however many times it
 * calls `auth()` (`requireUserId`, the page, the header). The proxy (`proxy.ts`) runs before the
 * render, outside that cache, so it asks once more: about two small queries per protected page.
 * Outside a server render (tests, route handlers) `cache` does nothing.
 * If the database can't be reached, this throws inside Auth.js's `jwt` callback and the visitor
 * is treated as signed out: failing closed, never open.
 */
export const sessionIsCurrent = cache(async (userId: string, version: number): Promise<boolean> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { sessionVersion: true },
  });
  return user !== null && user.sessionVersion === version;
});

/** Invalidates every session of `userId`, on every device. */
export async function revokeSessions(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
}

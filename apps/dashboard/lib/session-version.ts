import { cache } from "react";
import { prisma } from "@/lib/db";

/**
 * A server can't delete a signed cookie, so each one carries the user's `sessionVersion`. Raising
 * the number ends every older session.
 */

/**
 * Whether a session cookie carrying `version` is still valid.
 *
 * React's `cache` means one query per page render. If the database can't be reached this throws,
 * and Auth.js treats the visitor as signed out.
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

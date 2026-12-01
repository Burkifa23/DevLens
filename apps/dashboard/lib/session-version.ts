import { prisma } from "@/lib/db";

/**
 * Sessions are signed cookies (JWTs), which a server can't delete. So each cookie carries the
 * user's `sessionVersion` from when they logged in, and every request checks it is still the
 * current one. "Log out everywhere" bumps the number, and every older cookie stops working.
 */

/** Whether a session cookie for `userId` carrying `version` is still valid (false for a deleted user). */
export async function sessionIsCurrent(userId: string, version: number): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { sessionVersion: true } });
  return user !== null && user.sessionVersion === version;
}

/** Invalidates every session of `userId`, on every device. */
export async function revokeSessions(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
}

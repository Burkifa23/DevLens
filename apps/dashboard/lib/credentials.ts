import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { loginAllowed, recordLoginFailure, recordLoginSuccess } from "@/lib/login-guard";

const CredentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(72),
});

// A real bcrypt hash of a random string. Comparing against it when the email is unknown (or the
// account has no password, GitHub-only) makes "no such user" take as long as "wrong password",
// so login timing does not reveal which emails are registered.
const DUMMY_HASH = "$2b$12$1PLfzKOIz8Sk6mgfM.BlOuxIj0/zg2iG.7boq.pdrLmZKCYti39Ii";

/** What a successful password check returns; `sessionVersion` goes into the session cookie. */
export type VerifiedUser = { id: string; email: string; sessionVersion: number };

/**
 * The password check behind login (called by Auth.js's Credentials `authorize`, so it also
 * guards a direct POST to /api/auth/callback/credentials, not just our form).
 *
 * Returns the user, null for any wrong email or password (one answer, so it never reveals which
 * emails exist), or "rate-limited" when that email or IP has failed too often (lib/login-guard.ts).
 * A rate-limited attempt doesn't even run bcrypt.
 */
export async function verifyCredentials(
  raw: unknown,
  ip: string,
): Promise<VerifiedUser | null | "rate-limited"> {
  const parsed = CredentialsSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { email, password } = parsed.data;
  if (!loginAllowed(email, ip)) return "rate-limited";

  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.passwordHash || !ok) {
    recordLoginFailure(email, ip);
    return null;
  }
  recordLoginSuccess(email, ip);
  return { id: user.id, email: user.email, sessionVersion: user.sessionVersion };
}

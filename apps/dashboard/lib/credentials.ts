import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { loginAllowed, recordLoginFailure, recordLoginSuccess } from "@/lib/login-guard";

const CredentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(72),
});

// Compared against when the email is unknown, so timing doesn't reveal who has an account.
const DUMMY_HASH = "$2b$12$1PLfzKOIz8Sk6mgfM.BlOuxIj0/zg2iG.7boq.pdrLmZKCYti39Ii";

/** What a successful password check returns; `sessionVersion` goes into the session cookie. */
export type VerifiedUser = { id: string; email: string; sessionVersion: number };

/**
 * The password check behind login. It runs inside Auth.js, so it also guards direct POSTs to the
 * callback URL.
 *
 * Returns null for any wrong email or password, or "rate-limited" without running bcrypt.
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

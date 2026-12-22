import { prisma } from "@/lib/db";
import type { VerifiedUser } from "@/lib/credentials";

/** One entry of GitHub's GET /user/emails. */
export type GitHubEmail = { email: string; primary: boolean; verified: boolean };

/**
 * The user's primary GitHub email, only if verified. An unverified one could belong to someone else
 * and would open their DevLens account.
 */
export function pickVerifiedEmail(emails: GitHubEmail[]): string | null {
  const primary = emails.find((e) => e.primary && e.verified);
  return primary ? primary.email.trim().toLowerCase() : null;
}

/** Asks GitHub for the user's emails with the login's access token; null if that fails. */
export async function fetchGitHubEmails(accessToken: string): Promise<GitHubEmail[] | null> {
  try {
    const res = await fetch("https://api.github.com/user/emails", {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/vnd.github+json",
        "user-agent": "devlens",
      },
      cache: "no-store",
    });
    return res.ok ? ((await res.json()) as GitHubEmail[]) : null;
  } catch {
    return null;
  }
}

/**
 * Finds or creates the account for a verified GitHub email. An existing account that never
 * confirmed its email loses its password and sessions first.
 */
export async function findOrCreateGitHubUser(email: string): Promise<VerifiedUser> {
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, emailVerifiedAt: new Date() },
  });
  if (user.emailVerifiedAt)
    return { id: user.id, email: user.email, sessionVersion: user.sessionVersion };
  // Whoever set this password may not own the address. GitHub has just proved this user does, so
  // the password and its sessions go. An owner can set a new one through Forgot password.
  const proven = await prisma.user.update({
    where: { id: user.id },
    data: { emailVerifiedAt: new Date(), passwordHash: null, sessionVersion: { increment: 1 } },
  });
  return { id: proven.id, email: proven.email, sessionVersion: proven.sessionVersion };
}

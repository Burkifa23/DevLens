import { prisma } from "@/lib/db";
import type { VerifiedUser } from "@/lib/credentials";

/** One entry of GitHub's GET /user/emails. */
export type GitHubEmail = { email: string; primary: boolean; verified: boolean };

/**
 * The email a GitHub login is tied to: the account's primary email, and only if GitHub has
 * verified it. An unverified email could belong to someone else, and linking it would hand them
 * that person's DevLens account. Lowercased, like every DevLens email.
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
 * The DevLens account for a verified GitHub email: a new, confirmed account without a password;
 * or the existing account with that email. A confirmed one is joined as it is (so a password user
 * can also log in with GitHub). An unconfirmed one loses its password and its sessions first.
 */
export async function findOrCreateGitHubUser(email: string): Promise<VerifiedUser> {
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, emailVerifiedAt: new Date() },
  });
  if (user.emailVerifiedAt)
    return { id: user.id, email: user.email, sessionVersion: user.sessionVersion };
  // An account nobody has proved this address for: its password may belong to someone who signed
  // up with the address first. GitHub has just proved the address is this user's, so that password
  // goes, and every session it opened ends. A real owner who hadn't confirmed yet can set it again
  // through Forgot password.
  const proven = await prisma.user.update({
    where: { id: user.id },
    data: { emailVerifiedAt: new Date(), passwordHash: null, sessionVersion: { increment: 1 } },
  });
  return { id: proven.id, email: proven.email, sessionVersion: proven.sessionVersion };
}

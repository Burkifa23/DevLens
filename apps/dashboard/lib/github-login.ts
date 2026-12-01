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
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/vnd.github+json", "user-agent": "devlens" },
      cache: "no-store",
    });
    return res.ok ? ((await res.json()) as GitHubEmail[]) : null;
  } catch {
    return null;
  }
}

/**
 * The DevLens account for a verified GitHub email: the existing account with that email (so a
 * password user can also log in with GitHub), or a new one without a password.
 */
export async function findOrCreateGitHubUser(email: string): Promise<VerifiedUser> {
  const user = await prisma.user.upsert({ where: { email }, update: {}, create: { email } });
  return { id: user.id, email: user.email, sessionVersion: user.sessionVersion };
}

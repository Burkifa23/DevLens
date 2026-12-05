import { createHash, randomBytes } from "node:crypto";
import type { EmailTokenPurpose } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

export type { EmailTokenPurpose };

/**
 * How long each kind of emailed link works: a day to confirm an email (people get to it later),
 * an hour to reset a password (a reset link is a key to the account, so it should not linger).
 */
export const TOKEN_TTL_MS: Record<EmailTokenPurpose, number> = {
  verify_email: 24 * 60 * 60_000,
  reset_password: 60 * 60_000,
};

/**
 * The SHA-256 of a link token, as hex. Only this is stored, like the project secret keys: someone
 * who reads the database can't turn a row back into a working link.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Creates a new emailed-link token for `userId` and returns it (the only time it exists in plain
 * form: it goes into the email). 32 random bytes, base64url, so it is safe in a URL. Earlier
 * tokens of the same purpose are deleted in the same transaction, so only the latest link works.
 */
export async function issueToken(
  userId: string,
  purpose: EmailTokenPurpose,
  now: Date = new Date(),
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  // One transaction: the delete and the create succeed or fail together, so there is never a
  // moment with two working links, or with none.
  await prisma.$transaction([
    prisma.emailToken.deleteMany({ where: { userId, purpose } }),
    prisma.emailToken.create({
      data: {
        userId,
        purpose,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[purpose]),
      },
    }),
  ]);
  return token;
}

/** The unexpired token row for this raw token and purpose, if there is one. */
function findValid(token: string, purpose: EmailTokenPurpose, now: Date) {
  return prisma.emailToken.findFirst({
    // Looked up by hash (the raw token is never stored); purpose stops a confirm link from being
    // used as a reset link; `gt: now` means "expires later than now".
    where: { tokenHash: hashToken(token), purpose, expiresAt: { gt: now } },
    select: { id: true, userId: true, tokenHash: true },
  });
}

/**
 * Whether a link still works, without using it up. The reset page calls this to choose between
 * the form and "expired": opening a page (which mail scanners do on their own) must not burn it.
 */
export async function peekToken(
  token: string,
  purpose: EmailTokenPurpose,
  now: Date = new Date(),
): Promise<{ userId: string } | null> {
  const row = await findValid(token, purpose, now);
  return row ? { userId: row.userId } : null;
}

/**
 * Uses up a link: returns its user if the token is valid, unexpired and of this purpose, and
 * deletes it. The delete is the check that counts: of two simultaneous uses (a double-click, two
 * tabs) only the one whose `deleteMany` removed the row gets the user.
 */
export async function consumeToken(
  token: string,
  purpose: EmailTokenPurpose,
  now: Date = new Date(),
): Promise<{ userId: string } | null> {
  const row = await findValid(token, purpose, now);
  if (!row) return null;
  const { count } = await prisma.emailToken.deleteMany({
    where: { id: row.id, tokenHash: row.tokenHash },
  });
  return count === 1 ? { userId: row.userId } : null;
}

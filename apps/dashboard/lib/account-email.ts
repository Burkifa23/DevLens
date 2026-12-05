import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { appUrl, resetEmail, sendEmail, verificationEmail } from "@/lib/email";
import { emailAllowed } from "@/lib/email-guard";
import { consumeToken, issueToken } from "@/lib/email-tokens";
import { clearLoginFailuresFor } from "@/lib/login-guard";
import { PasswordSchema } from "@/lib/password";

/**
 * The account flows that go through email: confirming an address, and resetting a forgotten
 * password. Pages and server actions in app/(auth) call these; the rules live here so they can be
 * tested without a browser.
 */

export { FORGOT_PASSWORD_ANSWER } from "@/lib/account-email-copy";

/**
 * Emails `userId` a link to confirm their address. "limited" when that address or IP has had its
 * 3 (or 20) emails in the last 15 minutes. A send that fails still counts as "sent" to the
 * caller: the user can ask again, and sign-up must never fail because of email.
 */
export async function sendVerification(
  userId: string,
  ip: string,
): Promise<"sent" | "limited" | "already-verified"> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, emailVerifiedAt: true },
  });
  if (user.emailVerifiedAt) return "already-verified";
  if (!emailAllowed(user.email, ip)) return "limited";
  const token = await issueToken(userId, "verify_email");
  await sendEmail(verificationEmail(user.email, appUrl(`/verify-email?token=${token}`)));
  return "sent";
}

/**
 * Uses a confirm link: marks the link's own user as having proved their address. False if the link
 * is invalid, expired or used.
 */
export async function confirmEmail(token: string): Promise<boolean> {
  const found = await consumeToken(token, "verify_email");
  if (!found) return false;
  await prisma.user.update({ where: { id: found.userId }, data: { emailVerifiedAt: new Date() } });
  return true;
}

/**
 * Forgot password: emails a reset link if `rawEmail` (trimmed, lowercased) has an account and is
 * under the limit; otherwise does nothing. It returns nothing either way, so callers can't tell
 * the cases apart (see FORGOT_PASSWORD_ANSWER). Unconfirmed and GitHub-only accounts get a link
 * too: receiving it proves the address is theirs.
 */
export async function requestPasswordReset(rawEmail: string, ip: string): Promise<void> {
  const parsed = z.email().safeParse(rawEmail.trim().toLowerCase());
  if (!parsed.success) return;
  const user = await prisma.user.findUnique({
    where: { email: parsed.data },
    select: { id: true, email: true },
  });
  if (!user || !emailAllowed(user.email, ip)) return;
  const token = await issueToken(user.id, "reset_password");
  await sendEmail(resetEmail(user.email, appUrl(`/reset-password?token=${token}`)));
}

/**
 * Sets a new password from a reset link. The password is checked first, so a too-short try
 * doesn't use the link up. Then, together: the new hash; the address counts as confirmed (the
 * email reached its owner); `sessionVersion` goes up, which logs out every session, including any
 * held by whoever knew the old password; and any other reset links are deleted.
 */
export async function resetPassword(
  token: string,
  password: string,
): Promise<"done" | "invalid-token" | { error: string }> {
  const parsed = PasswordSchema.safeParse(password);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid password" };
  const found = await consumeToken(token, "reset_password");
  if (!found) return "invalid-token";
  const passwordHash = await bcrypt.hash(parsed.data, 12);
  const [user] = await prisma.$transaction([
    prisma.user.update({
      where: { id: found.userId },
      data: { passwordHash, emailVerifiedAt: new Date(), sessionVersion: { increment: 1 } },
      select: { email: true },
    }),
    prisma.emailToken.deleteMany({ where: { userId: found.userId, purpose: "reset_password" } }),
  ]);
  // Whoever controls the inbox can always get back in, even if someone kept failing logins for
  // this email to lock it (lib/login-guard.ts).
  clearLoginFailuresFor(user.email);
  return "done";
}

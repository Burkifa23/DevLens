import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { appUrl, resetEmail, sendEmail, verificationEmail } from "@/lib/email";
import { emailAllowed } from "@/lib/email-guard";
import { consumeToken, issueToken } from "@/lib/email-tokens";
import { clearLoginFailuresFor } from "@/lib/login-guard";
import { PasswordSchema } from "@/lib/password";

/** Confirming an address and resetting a password by email. */

export { FORGOT_PASSWORD_ANSWER } from "@/lib/account-email-copy";

/**
 * Emails `userId` a link to confirm their address, or returns "limited". A failed send still counts
 * as "sent": sign-up must never fail because of email.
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
 * Emails a reset link if `rawEmail` has an account and is under the limit. Returns nothing either
 * way, so callers can't tell the cases apart.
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
 * Sets a new password from a reset link. The password is checked first, so a too-short try doesn't
 * use up the link. Success also confirms the address and logs out every session.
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

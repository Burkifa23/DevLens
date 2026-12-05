/**
 * The account email flows (lib/account-email.ts): confirm your email, forgot password, reset
 * password, and sign-up sending the confirmation. Emails land in a temporary outbox folder, and
 * `lastLink` reads the link from the newest one, the way a user would click it.
 */
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { signUp } from "@/app/(auth)/actions";
import {
  confirmEmail,
  requestPasswordReset,
  resetPassword,
  sendVerification,
} from "@/lib/account-email";
import { prisma } from "@/lib/db";
import { resetEmailGuard } from "@/lib/email-guard";
import {
  LOGIN_FAILURES_PER_EMAIL_AND_IP,
  loginAllowed,
  recordLoginFailure,
  resetLoginGuard,
} from "@/lib/login-guard";
import { form } from "./setup";

const IP = "10.0.0.1";
let outbox: string;
let userId: string;

beforeEach(async () => {
  resetEmailGuard();
  outbox = mkdtempSync(path.join(tmpdir(), "outbox-"));
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("EMAIL_OUTBOX_DIR", outbox);
  vi.stubEnv("APP_URL", "https://devlenshq.dev");
  userId = (
    await prisma.user.create({
      data: { email: "a@b.co", passwordHash: await bcrypt.hash("old-password-1", 4) },
    })
  ).id;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

/** The emails written so far, oldest first. */
function emails(): Array<{ to: string; text: string }> {
  return readdirSync(outbox)
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(outbox, f), "utf8")));
}
/** The link in the newest email, and its token. */
function lastLink(): { url: string; token: string } {
  const url = emails()
    .at(-1)!
    .text.match(/https:\/\/devlenshq\.dev\/\S+token=\S+/)![0];
  return { url, token: new URL(url).searchParams.get("token")! };
}

test("sendVerification emails an APP_URL link that confirms the email once", async () => {
  expect(await sendVerification(userId, IP)).toBe("sent");
  expect(emails()[0].to).toBe("a@b.co");
  const { url, token } = lastLink();
  expect(url.startsWith("https://devlenshq.dev/verify-email?token=")).toBe(true);
  expect(await confirmEmail(token)).toBe(true);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).emailVerifiedAt,
  ).not.toBeNull();
  expect(await confirmEmail(token)).toBe(false);
});

test("an already confirmed user gets no email", async () => {
  await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
  expect(await sendVerification(userId, IP)).toBe("already-verified");
  expect(emails()).toHaveLength(0);
});

test("a confirm link confirms its own user, whoever opens it", async () => {
  const other = await prisma.user.create({ data: { email: "c@d.co", passwordHash: "x" } });
  await sendVerification(userId, IP);
  expect(await confirmEmail(lastLink().token)).toBe(true);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).emailVerifiedAt,
  ).toBeNull();
});

test("forgot password: finds the account whatever the case and spaces; unknown and over-limit send nothing", async () => {
  await requestPasswordReset("  A@B.CO ", IP);
  expect(emails().map((e) => e.to)).toEqual(["a@b.co"]);
  await expect(requestPasswordReset("nobody@b.co", IP)).resolves.toBeUndefined();
  expect(emails()).toHaveLength(1);
  await requestPasswordReset("a@b.co", IP);
  await requestPasswordReset("a@b.co", IP);
  await requestPasswordReset("a@b.co", IP); // the 4th for this address within 15 minutes
  expect(emails()).toHaveLength(3);
});

test("resetPassword sets the password, confirms the email, ends every session, and works once", async () => {
  await requestPasswordReset("a@b.co", IP);
  const { token } = lastLink();
  expect(await resetPassword(token, "short")).toEqual({
    error: "Password must be at least 10 characters",
  });
  // The short try didn't use it up.
  expect(await resetPassword(token, "a-new-password")).toBe("done");
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  expect(await bcrypt.compare("a-new-password", u.passwordHash!)).toBe(true);
  expect(u.emailVerifiedAt).not.toBeNull();
  expect(u.sessionVersion).toBe(1);
  expect(await resetPassword(token, "another-password")).toBe("invalid-token");
});

test("a password reset unlocks an email that someone kept failing logins for", async () => {
  resetLoginGuard();
  for (let ip = 0; ip < 10; ip++)
    for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL_AND_IP; i++)
      recordLoginFailure("a@b.co", `10.9.${ip}.1`);
  expect(loginAllowed("a@b.co", IP)).toBe(false);
  await requestPasswordReset("a@b.co", IP);
  expect(await resetPassword(lastLink().token, "a-new-password")).toBe("done");
  expect(loginAllowed("a@b.co", IP)).toBe(true);
});

test("a reset link opened in time but submitted after an hour is refused", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
  await requestPasswordReset("a@b.co", IP);
  vi.setSystemTime(new Date("2026-12-01T11:01:00Z"));
  expect(await resetPassword(lastLink().token, "a-new-password")).toBe("invalid-token");
});

test("links use APP_URL even when another address is configured for auth", async () => {
  vi.stubEnv("AUTH_URL", "https://evil.example");
  await requestPasswordReset("a@b.co", IP);
  expect(lastLink().url.startsWith("https://devlenshq.dev/reset-password?token=")).toBe(true);
});

test("sign-up sends the confirmation email", async () => {
  await signUp(form({ email: "new@b.co", password: "long-enough-pw" }));
  expect(emails().map((e) => e.to)).toEqual(["new@b.co"]);
});

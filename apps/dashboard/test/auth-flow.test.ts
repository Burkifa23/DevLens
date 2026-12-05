import bcrypt from "bcryptjs";
import { beforeEach, expect, test } from "vitest";
import { verifyCredentials } from "@/lib/credentials";
import { prisma } from "@/lib/db";
import { findOrCreateGitHubUser, pickVerifiedEmail } from "@/lib/github-login";
import { LOGIN_FAILURES_PER_EMAIL_AND_IP, resetLoginGuard } from "@/lib/login-guard";
import { revokeSessions, sessionIsCurrent } from "@/lib/session-version";

beforeEach(resetLoginGuard);

async function user(email = "a@b.co", password = "correct horse 1") {
  return prisma.user.create({ data: { email, passwordHash: await bcrypt.hash(password, 4) } });
}

test("verifyCredentials returns the user and its session version for the right password", async () => {
  const u = await user();
  expect(
    await verifyCredentials({ email: " A@B.co ", password: "correct horse 1" }, "10.0.0.1"),
  ).toEqual({
    id: u.id,
    email: "a@b.co",
    sessionVersion: 0,
  });
  expect(
    await verifyCredentials({ email: "a@b.co", password: "wrong password" }, "10.0.0.1"),
  ).toBeNull();
  expect(
    await verifyCredentials({ email: "nobody@b.co", password: "whatever12" }, "10.0.0.1"),
  ).toBeNull();
});

test("after 5 wrong passwords from one IP, that IP is rate-limited even with the right one, but the owner's IP is not", async () => {
  await user();
  for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL_AND_IP; i++)
    await verifyCredentials({ email: "a@b.co", password: "nope nope nope" }, "10.0.0.1");
  expect(
    await verifyCredentials({ email: "a@b.co", password: "correct horse 1" }, "10.0.0.1"),
  ).toBe("rate-limited");
  // Someone else's failed guesses must not lock the real owner out of their account.
  expect(
    await verifyCredentials({ email: "a@b.co", password: "correct horse 1" }, "10.0.0.2"),
  ).toMatchObject({ email: "a@b.co" });
});

test("a GitHub-only account (no password) can never log in with a password", async () => {
  await prisma.user.create({ data: { email: "gh@b.co" } });
  expect(
    await verifyCredentials({ email: "gh@b.co", password: "anything at all" }, "10.0.0.1"),
  ).toBeNull();
});

test("revoking sessions makes every earlier session version stale", async () => {
  const u = await user();
  expect(await sessionIsCurrent(u.id, 0)).toBe(true);
  await revokeSessions(u.id);
  expect(await sessionIsCurrent(u.id, 0)).toBe(false);
  expect(await sessionIsCurrent(u.id, 1)).toBe(true);
  // A deleted user's cookie is dead too.
  expect(await sessionIsCurrent("no-such-user", 0)).toBe(false);
});

test("pickVerifiedEmail uses only a verified primary email from GitHub", () => {
  expect(
    pickVerifiedEmail([
      { email: "old@b.co", primary: false, verified: true },
      { email: "Me@B.co", primary: true, verified: true },
    ]),
  ).toBe("me@b.co");
  expect(pickVerifiedEmail([{ email: "me@b.co", primary: true, verified: false }])).toBeNull();
  expect(pickVerifiedEmail([])).toBeNull();
});

test("GitHub login creates a confirmed account without a password", async () => {
  const created = await findOrCreateGitHubUser("new@b.co");
  expect(created).toMatchObject({ email: "new@b.co", sessionVersion: 0 });
  const row = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
  expect(row.passwordHash).toBeNull();
  expect(row.emailVerifiedAt).not.toBeNull();
});

test("GitHub login joins a confirmed account as it is", async () => {
  const existing = await prisma.user.update({
    where: { id: (await user("me@b.co")).id },
    data: { emailVerifiedAt: new Date() },
  });
  expect(await findOrCreateGitHubUser("me@b.co")).toEqual({
    id: existing.id,
    email: "me@b.co",
    sessionVersion: 0,
  });
  expect((await prisma.user.findUniqueOrThrow({ where: { id: existing.id } })).passwordHash).toBe(
    existing.passwordHash,
  );
});

test("GitHub login onto an unconfirmed password account removes that password and ends its sessions", async () => {
  // Someone may have signed up with this address before its owner: their password must not survive.
  const existing = await user("me@b.co");
  expect(await findOrCreateGitHubUser("me@b.co")).toEqual({
    id: existing.id,
    email: "me@b.co",
    sessionVersion: 1,
  });
  const row = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
  expect(row.passwordHash).toBeNull();
  expect(row.emailVerifiedAt).not.toBeNull();
});

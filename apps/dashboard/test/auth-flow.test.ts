import bcrypt from "bcryptjs";
import { beforeEach, expect, test } from "vitest";
import { verifyCredentials } from "@/lib/credentials";
import { prisma } from "@/lib/db";
import { findOrCreateGitHubUser, pickVerifiedEmail } from "@/lib/github-login";
import { LOGIN_FAILURES_PER_EMAIL, resetLoginGuard } from "@/lib/login-guard";
import { revokeSessions, sessionIsCurrent } from "@/lib/session-version";

beforeEach(resetLoginGuard);

async function user(email = "a@b.co", password = "correct horse 1") {
  return prisma.user.create({ data: { email, passwordHash: await bcrypt.hash(password, 4) } });
}

test("verifyCredentials returns the user and its session version for the right password", async () => {
  const u = await user();
  expect(await verifyCredentials({ email: " A@B.co ", password: "correct horse 1" }, "10.0.0.1")).toEqual({
    id: u.id,
    email: "a@b.co",
    sessionVersion: 0,
  });
  expect(await verifyCredentials({ email: "a@b.co", password: "wrong password" }, "10.0.0.1")).toBeNull();
  expect(await verifyCredentials({ email: "nobody@b.co", password: "whatever12" }, "10.0.0.1")).toBeNull();
});

test("after 5 wrong passwords the account is rate-limited, even with the right one", async () => {
  await user();
  for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL; i++) await verifyCredentials({ email: "a@b.co", password: "nope nope nope" }, "10.0.0.1");
  expect(await verifyCredentials({ email: "a@b.co", password: "correct horse 1" }, "10.0.0.2")).toBe("rate-limited");
});

test("a GitHub-only account (no password) can never log in with a password", async () => {
  await prisma.user.create({ data: { email: "gh@b.co" } });
  expect(await verifyCredentials({ email: "gh@b.co", password: "anything at all" }, "10.0.0.1")).toBeNull();
});

test("revoking sessions makes every earlier session version stale", async () => {
  const u = await user();
  expect(await sessionIsCurrent(u.id, 0)).toBe(true);
  await revokeSessions(u.id);
  expect(await sessionIsCurrent(u.id, 0)).toBe(false);
  expect(await sessionIsCurrent(u.id, 1)).toBe(true);
  expect(await sessionIsCurrent("no-such-user", 0)).toBe(false); // a deleted user's cookie is dead too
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

test("GitHub login links to the existing account with that email, or creates one without a password", async () => {
  const existing = await user("me@b.co");
  expect((await findOrCreateGitHubUser("me@b.co")).id).toBe(existing.id);
  const created = await findOrCreateGitHubUser("new@b.co");
  expect(created).toMatchObject({ email: "new@b.co", sessionVersion: 0 });
  expect((await prisma.user.findUniqueOrThrow({ where: { id: created.id } })).passwordHash).toBeNull();
});

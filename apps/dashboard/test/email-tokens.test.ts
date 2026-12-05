/**
 * Single-use email link tokens (lib/email-tokens.ts): only a hash is stored, each works once
 * (even under two simultaneous uses), expires (24 h verify, 1 h reset), and a newer link
 * replaces older ones of the same purpose.
 */
import { beforeEach, expect, test } from "vitest";
import { prisma } from "@/lib/db";
import { consumeToken, hashToken, issueToken, peekToken } from "@/lib/email-tokens";

let userId: string;
beforeEach(async () => {
  userId = (await prisma.user.create({ data: { email: "a@b.co", passwordHash: "x" } })).id;
});

test("stores only the hash of the token", async () => {
  const token = await issueToken(userId, "verify_email");
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const rows = await prisma.emailToken.findMany();
  expect(rows).toHaveLength(1);
  expect(rows[0].tokenHash).toBe(hashToken(token));
  expect(JSON.stringify(rows)).not.toContain(token);
});

test("a token works once", async () => {
  const token = await issueToken(userId, "reset_password");
  expect(await consumeToken(token, "reset_password")).toEqual({ userId });
  expect(await consumeToken(token, "reset_password")).toBeNull();
});

test("two simultaneous uses: exactly one wins", async () => {
  const token = await issueToken(userId, "reset_password");
  const results = await Promise.all([
    consumeToken(token, "reset_password"),
    consumeToken(token, "reset_password"),
  ]);
  expect(results.filter(Boolean)).toHaveLength(1);
});

test("expires after 24 h (verify) and 1 h (reset)", async () => {
  const t0 = new Date("2026-12-01T10:00:00Z");
  const v = await issueToken(userId, "verify_email", t0);
  const r = await issueToken(userId, "reset_password", t0);
  expect(await peekToken(r, "reset_password", new Date(t0.getTime() + 59 * 60_000))).toEqual({
    userId,
  });
  expect(await consumeToken(r, "reset_password", new Date(t0.getTime() + 61 * 60_000))).toBeNull();
  expect(await consumeToken(v, "verify_email", new Date(t0.getTime() + 25 * 3600_000))).toBeNull();
});

test("a newer link replaces older ones of the same purpose only", async () => {
  const old = await issueToken(userId, "reset_password");
  const verify = await issueToken(userId, "verify_email");
  const fresh = await issueToken(userId, "reset_password");
  expect(await consumeToken(old, "reset_password")).toBeNull();
  expect(await consumeToken(fresh, "reset_password")).toEqual({ userId });
  expect(await consumeToken(verify, "verify_email")).toEqual({ userId });
});

test("the wrong purpose is rejected", async () => {
  const token = await issueToken(userId, "verify_email");
  expect(await consumeToken(token, "reset_password")).toBeNull();
  expect(await peekToken("not-a-token", "verify_email")).toBeNull();
});

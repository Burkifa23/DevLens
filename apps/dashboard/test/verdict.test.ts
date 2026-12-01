import { expect, test } from "vitest";
import { verdictOf } from "@/lib/verdict";
import { networkFailTrace, registrationTrace } from "./fixtures/traces";

test("verdictOf names the root cause, its code, the reason without the code, and file:line", () => {
  expect(verdictOf(registrationTrace)).toEqual({
    name: "DemoUser.create",
    badge: "P2002",
    reason: expect.not.stringMatching(/^P2002/),
    where: "registration.ts:14",
  });
  expect(verdictOf(registrationTrace)!.reason).toMatch(/Unique constraint failed/);
});

test("verdictOf falls back to the HTTP status, and invents nothing when there is none", () => {
  const verdict = verdictOf(networkFailTrace)!;
  expect(verdict.badge).toBeNull(); // no httpStatus, no Prisma code: no made-up badge
  expect(verdict.reason).toBe("TypeError: Failed to fetch");
  expect(verdict.where).toBeUndefined();
});

test("verdictOf is null when nothing failed", () => {
  expect(verdictOf(registrationTrace.map((s) => ({ ...s, status: "ok" as const })))).toBeNull();
});

import { expect, test } from "vitest";
import { edgeLabel, prismaCode, statusChip } from "@/lib/span-labels";
import { networkFailTrace, registrationTrace } from "./fixtures/traces";

const [click, fetchSpan, http, fn, db] = registrationTrace;

test("prismaCode reads the SDK's '<code>: <reason>' prefix", () => {
  expect(prismaCode(db.errorMessage)).toBe("P2002");
  expect(prismaCode("TypeError: x is undefined")).toBeNull();
  expect(prismaCode(undefined)).toBeNull();
});

test("statusChip prefers httpStatus, then Prisma code, then 'error'", () => {
  expect(statusChip(http)).toBe("409");
  expect(statusChip(db)).toBe("P2002");
  expect(statusChip(fn)).toBe("P2002");
  expect(statusChip({ ...click, status: "error", errorMessage: undefined })).toBe("error");
  expect(statusChip({ ...click, status: "ok" })).toBeNull();
});

test("edgeLabel uses only real attributes", () => {
  expect(edgeLabel(fetchSpan)).toBe("POST /api/register → 409");
  expect(edgeLabel(db)).toBe("DemoUser.create → P2002");
  expect(edgeLabel({ ...db, status: "ok", errorMessage: undefined })).toBe("DemoUser.create");
  expect(edgeLabel({ ...http, attributes: { method: "POST", path: "/x" } })).toBe("POST /x");
  expect(edgeLabel(fn)).toBeNull();
});

test("a network failure gets an 'error' chip and no invented status", () => {
  const fetchFailed = networkFailTrace[1]; // "TypeError: Failed to fetch", no httpStatus
  expect(statusChip(fetchFailed)).toBe("error");
  expect(edgeLabel(fetchFailed)).toBe("POST /api/register");
});

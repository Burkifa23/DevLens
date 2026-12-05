import { readFileSync } from "node:fs";
import path from "node:path";
import type { StoredSpan } from "@devlenshq/shared";
import { expect, test } from "vitest";
import { decodeOtlpProtobuf } from "@/lib/otlp/decode";
import { mapOtlpRequest } from "@/lib/otlp/map";
import { verdictOf } from "@/lib/verdict";

/**
 * Real OTLP/protobuf requests, recorded from small apps instrumented with each language's
 * official OpenTelemetry SDK (see fixtures/otlp/README.md). Each app registers the same email
 * twice; the second request fails on a unique constraint.
 */
const FIXTURES = [
  {
    name: "python",
    message: "UNIQUE constraint failed: users.email",
    file: "services/registration.py",
  },
  { name: "node", message: "UNIQUE constraint failed: users.email", file: "src/register.cjs" },
  {
    name: "java",
    message: "Unique index or primary key violation",
    file: "RegistrationService.java",
  },
];

for (const fixture of FIXTURES) {
  test(`${fixture.name}: a real exporter's failing registration maps to a DevLens trace with its root cause`, () => {
    const bytes = readFileSync(path.join(__dirname, "fixtures", "otlp", `${fixture.name}.bin`));
    const { spans, rejected } = mapOtlpRequest(decodeOtlpProtobuf(bytes));
    expect(rejected).toBe(0);

    // The failing trace: the one whose database span failed.
    const failedDb = spans.find((s) => s.kind === "database" && s.status === "error");
    expect(failedDb?.errorMessage).toContain(fixture.message);
    const trace: StoredSpan[] = spans
      .filter((s) => s.traceId === failedDb!.traceId)
      .map((s) => ({ ...s, ingestSource: "server-secret" }));
    expect(trace.some((s) => s.kind === "http")).toBe(true);

    // The verdict the trace page would show: broke at the database step, with the app's file
    // somewhere on the path.
    const verdict = verdictOf(trace)!;
    expect(verdict.name).toBe(failedDb!.name);
    expect(trace.some((s) => s.source?.file === fixture.file)).toBe(true);

    // Nothing the app's user typed, and no SQL, reaches DevLens.
    const stored = JSON.stringify(spans);
    expect(stored).not.toContain("a@b.c");
    expect(stored).not.toMatch(/INSERT INTO/i);
  });
}

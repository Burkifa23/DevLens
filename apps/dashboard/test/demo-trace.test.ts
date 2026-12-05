import { expect, test } from "vitest";
import { SpanSchema } from "@devlenshq/shared";
import { demoTrace } from "@/lib/demo-trace";
import { explainSteps } from "@/lib/explain";
import { failurePath } from "@/lib/trace-graph";

test("the demo trace is valid span data with one failing path to the database", () => {
  for (const stored of demoTrace) {
    const wire: Record<string, unknown> = { ...stored };
    delete wire.ingestSource; // decided by the server, never part of a span on the wire
    expect(SpanSchema.safeParse(wire).success).toBe(true);
  }
  expect(failurePath(demoTrace).at(-1)).toMatchObject({
    kind: "database",
    name: "DemoUser.create",
  });
  expect(explainSteps(demoTrace)).toHaveLength(5);
});

test("the demo trace holds no email address", () => {
  expect(JSON.stringify(demoTrace)).not.toMatch(/@[\w-]+\./);
});

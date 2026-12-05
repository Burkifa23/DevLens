import { expect, test } from "vitest";
import { explainSteps } from "@/lib/explain";
import { networkFailTrace, okTrace, registrationTrace } from "./fixtures/traces";

test("duplicate registration reads as five plain steps", () => {
  const steps = explainSteps(registrationTrace);
  expect(steps.map((s) => s.text)).toEqual([
    'You triggered "Submit registration" in the browser.',
    "The browser sent POST /api/register and got 409 back.",
    "The server handled POST /api/register and answered 409.",
    "The server ran RegistrationService.registerUser, which failed.",
    "The database rejected DemoUser.create with P2002 (a unique constraint failed). This is where it broke.",
  ]);
  expect(steps.map((s) => s.title)).toEqual(registrationTrace.map((s) => s.name));
  expect(steps.at(-1)).toMatchObject({
    rootCause: true,
    source: { file: "apps/demo-app/services/registration.ts", line: 14 },
  });
  expect(steps.filter((s) => s.rootCause)).toHaveLength(1);
});

test("no failure gives no steps", () => expect(explainSteps(okTrace)).toEqual([]));

test("an unknown Prisma code is shown as-is", () => {
  const t = registrationTrace.map((s, i) => (i === 4 ? { ...s, errorMessage: "P2999: odd" } : s));
  expect(explainSteps(t).at(-1)!.text).toBe(
    "The database rejected DemoUser.create with P2999. This is where it broke.",
  );
});

test("a non-Prisma error quotes its message, or says only that it failed", () => {
  expect(explainSteps(networkFailTrace).map((s) => s.text)).toEqual([
    'You triggered "Submit registration" in the browser.',
    'The browser sent POST /api/register. It failed with "TypeError: Failed to fetch". This is where it broke.',
  ]);
  const silent = networkFailTrace.map((s, i) => (i === 1 ? { ...s, errorMessage: undefined } : s));
  expect(explainSteps(silent).at(-1)!.text).toBe(
    "The browser sent POST /api/register. It failed. This is where it broke.",
  );
});

test("a thrown error in a function that is the root cause keeps its message", () => {
  const fnFails: typeof registrationTrace = [
    { ...registrationTrace[2], parentSpanId: undefined, status: "error" },
    {
      ...registrationTrace[3],
      errorMessage: "TypeError: cannot read properties of undefined (reading 'email')",
    },
  ];
  expect(explainSteps(fnFails).at(-1)!.text).toBe(
    `The server ran RegistrationService.registerUser, which failed. It failed with "TypeError: cannot read properties of undefined (reading 'email')". This is where it broke.`,
  );
});

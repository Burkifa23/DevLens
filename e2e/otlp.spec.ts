/**
 * OpenTelemetry end to end (OpenTelemetry ingest, Task 6): the DevLens browser SDK in front of a
 * Python backend that only knows OpenTelemetry. The browser's fetch carries `traceparent`, Flask's
 * OTel instrumentation continues it, and the Python spans arrive through /api/otlp/v1/traces: one
 * trace across Browser, Server and Database, with the real IntegrityError and the Python file.
 *
 * Opt-in, because it needs Python 3.12+: run with DEVLENS_E2E_PYTHON=1 (the first run creates
 * e2e/fixtures/python-otel/.venv and installs its pinned requirements).
 */
import { expect, test } from "@playwright/test";
import { loginToDashboard, state } from "./helpers";

test.skip(process.env.DEVLENS_E2E_PYTHON !== "1", "needs Python 3.12+: set DEVLENS_E2E_PYTHON=1");

test("browser SDK + an OpenTelemetry Python backend make one trace with its root cause", async ({
  page,
}) => {
  const email = `otel-${Date.now()}@test.dev`;
  await page.goto(state.pythonApp);
  const register = (e: string) =>
    page.evaluate(
      (x) => (window as unknown as { register: (e: string) => Promise<number> }).register(x),
      e,
    );
  expect(await register(email)).toBe(201);
  expect(await register(email)).toBe(500); // the unique email: a real sqlite IntegrityError

  await loginToDashboard(page);
  await page.getByRole("link", { name: /Demo/ }).click();
  await page.getByRole("link", { name: "Failed only" }).click();
  // Browser spans arrive about 2 s after the action, Python's within a second; the list refreshes
  // itself.
  const row = page
    .getByRole("table")
    .getByRole("row")
    .filter({ hasText: "Register twice" })
    .filter({ hasText: "INSERT" }); // "What broke": the failing SQLite insert
  await row.first().getByRole("link").click({ timeout: 30_000 });

  // One trace across all three lanes: the browser action, the Flask request, the SQLite insert.
  await expect(page.getByTestId("span-node").filter({ hasText: "Register twice" })).toBeVisible();
  await expect(
    page.getByTestId("span-node").filter({ hasText: "POST /api/register" }).first(),
  ).toBeVisible();
  await expect(page.getByTestId("span-node-error")).toContainText("INSERT");
  // The Python file, made repo-relative through devlens.repo_root, on the failing path.
  await expect(page.getByTestId("span-node").filter({ hasText: "app.py" })).toBeVisible();
  await expect(page.getByText(/UNIQUE constraint failed: users\.email/).first()).toBeVisible();
  // Nothing typed into the form reached DevLens.
  await expect(page.getByText(email)).toHaveCount(0);
});

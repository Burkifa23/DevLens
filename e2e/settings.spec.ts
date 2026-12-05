/**
 * The second round of critique fixes, in a real browser: editable origins, replacing a lost
 * secret key, failures grouped by what broke, and the 404 written as a verdict. Uses its own
 * project, so the shared Demo project's origins (which other tests rely on) are never changed.
 */
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { loginToDashboard, state } from "./helpers";

test("settings: edit origins and the repo, and replace a lost secret key", async ({ page }) => {
  await loginToDashboard(page);
  const name = `Settings ${Date.now()}`;
  await page.getByLabel("Project name").fill(name);
  await page.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Open project settings" }).click();
  await page.waitForURL(/\/settings$/);
  await page.waitForLoadState("networkidle"); // the form is interactive once React has hydrated

  await page
    .getByLabel("Allowed origins")
    .fill("https://shop.example.com/checkout\nhttp://localhost:3000");
  await page.getByLabel("GitHub repository (optional)").fill("https://github.com/acme/shop");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(page.getByLabel("Allowed origins")).toHaveValue(
    "https://shop.example.com\nhttp://localhost:3000",
  ); // normalised

  await page.getByLabel("GitHub repository (optional)").fill("https://evil.example/x");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Invalid repository URL")).toBeVisible();

  await page.getByRole("button", { name: "Replace secret key" }).click();
  // Says what happens first.
  await expect(page.getByText("will stop working immediately")).toBeVisible();
  await page.getByRole("button", { name: "Replace the secret key" }).click();
  await expect(page.getByText(/sk_[0-9a-f]{32}/)).toBeVisible();
});

test("By failure groups identical failures into one row with a count", async ({ page }) => {
  const model = `Widget${randomBytes(3).toString("hex")}`;
  const hex = (n: number) => randomBytes(n).toString("hex");
  for (let i = 0; i < 3; i++) {
    const traceId = hex(16);
    const root = hex(8);
    const at = new Date(Date.now() - i * 1000).toISOString();
    const res = await page.request.post(`${state.dashboard}/api/ingest`, {
      headers: { "content-type": "text/plain" },
      data: JSON.stringify({
        key: state.secretKey,
        spans: [
          {
            id: root,
            traceId,
            name: "Save widget",
            kind: "http",
            startTime: at,
            durationMs: 20,
            status: "error",
            attributes: { httpStatus: 500 },
          },
          {
            id: hex(8),
            traceId,
            parentSpanId: root,
            name: `${model}.create`,
            kind: "database",
            startTime: at,
            durationMs: 5,
            status: "error",
            errorMessage: "P2002: Unique constraint failed",
            attributes: { model, operation: "create" },
          },
        ],
      }),
    });
    expect(res.status()).toBe(202);
  }
  await loginToDashboard(page);
  await page.goto(`${state.dashboard}/projects/${state.projectId}`);
  await page.getByRole("link", { name: "By failure" }).click();
  const row = page.getByRole("listitem").filter({ hasText: `${model}.create` });
  await expect(row).toContainText("3 times");
  await expect(row).toContainText("P2002");
  await row.getByRole("link", { name: `${model}.create` }).click();
  await expect(page.getByTestId("span-node-error")).toContainText(`${model}.create`);
});

test("the 404 reads like a failed trace: where it broke, and the code", async ({ page }) => {
  await page.goto(`${state.dashboard}/no-such-place`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing here");
  await expect(page.getByText("/no-such-place")).toBeVisible();
  await expect(page.getByText("404", { exact: true })).toBeVisible();
});

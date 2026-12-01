/**
 * The main debugging story, end to end (Task 11 Step 1): a failure in the demo app becomes a
 * trace the dashboard can show, down to the failing line, without exposing the user's data.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const state = JSON.parse(readFileSync("e2e/.state.json", "utf8")) as {
  dashboard: string; demo: string; email: string; password: string; projectId: string;
};

/** Waits for the browser SDK to deliver spans (it flushes about 2 s after an action). */
const spansDelivered = (page: Page) =>
  page.waitForResponse((r) => r.url() === `${state.dashboard}/api/ingest` && r.request().method() === "POST");

/** Registers on the demo app and waits until the outcome is shown and the spans are sent. */
async function registerOnDemo(page: Page, email: string) {
  await page.goto(state.demo);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Name").fill("E2E User");
  const delivered = spansDelivered(page);
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByRole("status")).not.toBeEmpty();
  await delivered;
}

async function loginToDashboard(page: Page) {
  await page.goto(`${state.dashboard}/login`);
  await page.getByLabel("Email").fill(state.email);
  await page.getByLabel("Password").fill(state.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

test("duplicate registration is traceable end to end", async ({ page }) => {
  const email = `dup-${Date.now()}@test.dev`;
  await registerOnDemo(page, email);
  await registerOnDemo(page, email);

  await loginToDashboard(page);
  await page.getByRole("link", { name: /Demo/ }).click();
  await page.getByLabel("Errors only").check();
  await page.getByRole("button", { name: "Apply" }).click();
  // Server spans arrive in the background too; the live list (Task 14) picks the trace up.
  await page.getByRole("table").getByRole("link", { name: /Submit registration/ }).first().click({ timeout: 20_000 });

  await expect(page.getByTestId("span-node-error")).toContainText("DemoUser.create");
  await page.getByTestId("span-node-error").click();
  await expect(page.getByTestId("inspector")).toContainText("services/registration.ts");
  await expect(page.getByTestId("inspector")).not.toContainText(email);
});

test("concurrent registrations produce two separate traces", async ({ page }) => {
  await page.goto(state.demo);
  const delivered = spansDelivered(page);
  await page.getByRole("button", { name: "Register twice concurrently" }).click();
  await expect(page.getByRole("status")).not.toBeEmpty();
  await delivered;

  await loginToDashboard(page);
  await page.goto(`${state.dashboard}/projects/${state.projectId}?q=${encodeURIComponent("(concurrent)")}`);
  await expect(page.getByRole("table").getByRole("link", { name: "Submit registration (concurrent)" })).toHaveCount(2, {
    timeout: 20_000,
  });
});

test("signed-out users cannot open a trace", async ({ page }) => {
  await page.goto(`${state.dashboard}/projects/${state.projectId}/traces/${"a".repeat(32)}`);
  await expect(page).toHaveURL(/\/login/);
});

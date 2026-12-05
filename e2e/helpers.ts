/** Shared state and steps for the end-to-end specs (Task 11). */
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

/** Written by e2e/prepare.ts: the apps' addresses, the login and the Demo project's id. */
export const state = JSON.parse(readFileSync("e2e/.state.json", "utf8")) as {
  dashboard: string;
  demo: string;
  fixtureApp: string;
  fixtureApi: string;
  pythonApp: string;
  email: string;
  password: string;
  projectId: string;
  publicKey: string;
  secretKey: string;
  loadSecretKey: string;
};

/** Resolves when the browser SDK delivers spans (it flushes about 2 s after an action). */
export const spansDelivered = (page: Page) =>
  page.waitForResponse(
    (r) => r.url() === `${state.dashboard}/api/ingest` && r.request().method() === "POST",
  );

/** Registers on the demo app and waits until the outcome is shown and the spans are sent. */
export async function registerOnDemo(page: Page, email: string) {
  await page.goto(state.demo);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Name").fill("E2E User");
  const delivered = spansDelivered(page);
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByRole("status")).not.toBeEmpty();
  await delivered;
}

export async function loginToDashboard(page: Page) {
  await page.goto(`${state.dashboard}/login`);
  await page.getByLabel("Email").fill(state.email);
  await page.getByLabel("Password").fill(state.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

/** Registers `email` twice, then opens the failed registration's trace in the dashboard. */
export async function openDuplicateRegistrationTrace(page: Page, email: string) {
  await registerOnDemo(page, email);
  await registerOnDemo(page, email);
  await loginToDashboard(page);
  await page.goto(`${state.dashboard}/projects/${state.projectId}?errors=1`);
  // Server spans arrive in the background too; the live list (Task 14) picks the trace up.
  await page
    .getByRole("table")
    .getByRole("link", { name: /Submit registration/ })
    .first()
    .click({ timeout: 20_000 });
  await expect(page.getByTestId("span-node-error")).toContainText("DemoUser.create");
}

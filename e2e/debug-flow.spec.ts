/**
 * The main debugging story, end to end (Task 11 Step 1): a failure in the demo app becomes a
 * trace the dashboard can show, down to the failing line, without exposing the user's data.
 */
import { expect, test, type Page } from "@playwright/test";
import { loginToDashboard, registerOnDemo, spansDelivered, state } from "./helpers";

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
  // Explorer v2: lanes, status chips, labelled edges and arrow-key navigation.
  await expect(page.getByText("Database", { exact: true }).first()).toBeVisible(); // lane label
  await expect(page.getByTestId("span-node-error")).toContainText("P2002");
  await expect(page.getByText("POST /api/register → 409").first()).toBeVisible(); // edge label
  await page.getByTestId("span-node").first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("span-node").nth(1)).toBeFocused();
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

/** Makes a duplicate registration on the demo, then opens its trace in the dashboard. */
async function openDuplicateRegistration(page: Page) {
  const email = `walk-${Date.now()}@test.dev`;
  await registerOnDemo(page, email);
  await registerOnDemo(page, email);
  await loginToDashboard(page);
  await page.getByRole("link", { name: /Demo/ }).click();
  await page.getByLabel("Errors only").check();
  await page.getByRole("button", { name: "Apply" }).click();
  await page.getByRole("table").getByRole("link", { name: /Submit registration/ }).first().click({ timeout: 20_000 });
  await expect(page.getByTestId("span-node-error")).toContainText("DemoUser.create");
}

test("the walk-through steps along the failing path and replays it", async ({ page }) => {
  await openDuplicateRegistration(page);
  await page.getByRole("radio", { name: "Walk through" }).click();
  const panel = page.getByTestId("walk-through");
  await expect(panel).toContainText("Step 1 of 5");
  await expect(panel).toContainText('You triggered "Submit registration" in the browser.');
  await page.getByRole("button", { name: "Step 5", exact: true }).click();
  await expect(panel).toContainText("P2002 (a unique constraint failed)");
  await expect(panel).toContainText("services/registration.ts"); // real SDK line number may move
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(panel).toContainText("Step 1 of 5");
  await expect(panel).toContainText("Step 2 of 5", { timeout: 3000 });
  await page.getByRole("radio", { name: "Explore" }).click();
  await expect(page.getByTestId("inspector")).toBeVisible();
});

/**
 * The public demo (UI redesign Task 6): the explorer on a bundled sample trace, with no login
 * and no database, so a visitor (or an examiner) can try DevLens straight away.
 */
import { expect, test } from "@playwright/test";
import { state } from "./helpers";

test("the demo explorer works signed out", async ({ page }) => {
  await page.goto(`${state.dashboard}/demo`);
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByTestId("span-node-error")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Copy context for AI" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Sign up/ })).toBeVisible();
  await page.getByRole("radio", { name: "Walk through" }).click();
  await page.getByRole("button", { name: "Step 5", exact: true }).click();
  await expect(page.getByTestId("walk-through")).toContainText("services/registration.ts:14");
});

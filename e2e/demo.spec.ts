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
  await expect(page.getByText(/to export a failure like this/)).toBeVisible(); // export swapped for a sign-up prompt
  await page.getByRole("radio", { name: "Walk through" }).click();
  await page.getByRole("button", { name: "Step 5", exact: true }).click();
  await expect(page.getByTestId("walk-through")).toContainText("services/registration.ts:14");
});

test("the landing page offers both paths and previews a failing trace", async ({ page }) => {
  await page.goto(state.dashboard);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Follow a failure from the click to the database.");
  await expect(page.getByRole("link", { name: "Use it on your project" })).toHaveAttribute("href", "/signup");
  await expect(page.getByText("This is where it broke.")).toBeVisible({ timeout: 12_000 });
  await page.getByRole("link", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
});

test("arrow keys reach an off-screen node by panning the graph, not scrolling the canvas", async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 }); // narrower than the graph at its minimum zoom
  await page.goto(`${state.dashboard}/demo`);
  await page.getByTestId("span-node").first().focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  const target = page.getByTestId("span-node-error");
  await expect(target).toBeFocused();
  const canvas = page.locator(".react-flow");
  expect(await canvas.evaluate((el) => el.scrollLeft + el.scrollTop)).toBe(0); // the drawing never shifts
  // Polled: the graph's first fit settles just after load, and the end state is what a user sees.
  await expect
    .poll(async () => {
      const [box, area] = [await target.boundingBox(), await canvas.boundingBox()];
      return box!.x >= area!.x && box!.x + box!.width <= area!.x + area!.width;
    })
    .toBe(true);
});

test("the landing preview stops moving once its story is told", async ({ page }) => {
  await page.goto(state.dashboard);
  await expect(page.getByText("This is where it broke.")).toBeVisible({ timeout: 12_000 });
  const preview = page.locator("figure");
  await expect(preview.locator(".react-flow__edge.animated")).toHaveCount(0); // no endless flowing dashes
  await expect(preview.locator(".devlens-root-cause")).toHaveCount(0); // no endless pulse
});

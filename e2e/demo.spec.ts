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
  await expect(page.getByRole("button", { name: /for AI/ })).toHaveCount(0);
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
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Graph" }).click(); // narrow screens open on the Timeline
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

test("the landing trace replays its walk-through on a loop until you stop it", async ({ page }) => {
  await page.goto(state.dashboard);
  const panel = page.getByTestId("walk-through");
  await expect(panel).toContainText("Step 2 of 5", { timeout: 10_000 }); // it plays by itself
  await expect(panel).toContainText("Step 1 of 5", { timeout: 15_000 }); // and starts again after the root cause
  // WCAG 2.2.2: moving content can be stopped, and then it stays put.
  await page.getByRole("button", { name: "Stop replay" }).click();
  const stoppedAt = await panel.getByText(/Step \d of 5/).textContent();
  await page.waitForTimeout(3_500);
  await expect(panel.getByText(/Step \d of 5/)).toHaveText(stoppedAt!);
});

test("clicking the landing trace hands control to the visitor, and reduced motion never autoplays", async ({ page, browser }) => {
  await page.goto(state.dashboard);
  const panel = page.getByTestId("walk-through");
  await expect(panel).toContainText("Step 2 of 5", { timeout: 10_000 });
  await page.getByRole("button", { name: "Step 4", exact: true }).click(); // jump, like in the dashboard
  await page.waitForTimeout(3_500);
  await expect(panel).toContainText("Step 4 of 5"); // no longer playing
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();

  const reduced = await browser.newPage({ reducedMotion: "reduce" });
  await reduced.goto(state.dashboard);
  await reduced.waitForTimeout(3_000);
  await expect(reduced.getByTestId("walk-through")).toHaveCount(0); // stays in Explore
  await expect(reduced.getByTestId("span-node-error")).toBeVisible(); // still fully usable
  await reduced.close();
});

test("keyboard shortcuts step through the walk-through, and ? opens the guide", async ({ page }) => {
  await page.goto(`${state.dashboard}/demo`);
  await page.waitForLoadState("networkidle"); // the shortcut listener exists only once React has hydrated
  await page.keyboard.press("?");
  const guide = page.getByRole("region", { name: "How to read this graph" });
  await expect(guide).toContainText("The failing path");
  await expect(guide).not.toContainText("Copy for your AI agent"); // no export on the demo
  await page.keyboard.press("j"); // starts the walk-through at step 1
  const panel = page.getByTestId("walk-through");
  await expect(panel).toContainText("Step 1 of 5");
  await page.keyboard.press("j");
  await expect(panel).toContainText("Step 2 of 5");
  await page.keyboard.press("k");
  await expect(panel).toContainText("Step 1 of 5");
  await page.keyboard.press("w"); // back to Explore
  await expect(panel).toHaveCount(0);
});

test("the docs are public and read front to back", async ({ page }) => {
  await page.goto(`${state.dashboard}/`);
  await page.getByRole("link", { name: "Docs" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DevLens documentation");
  const sidebar = page.getByRole("navigation", { name: "Documentation" });
  await expect(sidebar.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  // The header marks the section you're in, on every docs page.
  const header = page.getByRole("navigation", { name: "Account" });
  await expect(header.getByRole("link", { name: "Docs" })).toHaveAttribute("aria-current", "page");
  await expect(header.getByRole("link", { name: "Log in" })).not.toHaveAttribute("aria-current", "page");
  await page.getByRole("navigation", { name: "Previous and next page" }).getByRole("link", { name: /Quickstart/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quickstart");
  await expect(page.getByText("npm install @devlenshq/sdk-browser @devlenshq/sdk-node")).toBeVisible();
  await sidebar.getByRole("link", { name: "Troubleshooting" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Troubleshooting");
});

test("the landing page says which stacks DevLens works with, and the docs picker gives each one's setup", async ({ page }) => {
  await page.goto(state.dashboard);
  const stacks = page.getByRole("region", { name: "Works with your stack" });
  for (const name of ["React", "Python", "Java", ".NET", "Go", "PHP", "Ruby", "PostgreSQL"]) {
    await expect(stacks.getByText(name, { exact: true })).toBeVisible();
  }
  await stacks.getByRole("link", { name: "Connect a backend" }).click();
  await page.waitForLoadState("networkidle"); // the picker is interactive once React has hydrated
  await page.getByText("Java / Kotlin", { exact: true }).click(); // the visible label, as a user would
  await expect(page.getByRole("radio", { name: "Java / Kotlin" })).toBeChecked();
  await expect(page.getByText("java -javaagent:opentelemetry-javaagent.jar -jar my-api.jar")).toBeVisible();
  await expect(page.getByText(/OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=".*\/api\/otlp\/v1\/traces"/)).toBeVisible();
});

test("on a phone, a trace opens on the Timeline (a vertical list), with the graph one tap away", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${state.dashboard}/demo`);
  await expect(page.getByRole("tab", { name: "Timeline" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Graph" }).click();
  await expect(page.getByTestId("span-node-error")).toBeVisible();
});

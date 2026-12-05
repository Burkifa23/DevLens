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
  // Export swapped for a sign-up prompt.
  await expect(page.getByText(/to export a failure like this/)).toBeVisible();
  await page.getByRole("radio", { name: "Walk through" }).click();
  await page.getByRole("button", { name: /^Step 5:/ }).click();
  await expect(page.getByTestId("walk-through")).toContainText("services/registration.ts:14");
});

test("the landing page offers both paths and previews a failing trace", async ({ page }) => {
  await page.goto(state.dashboard);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Follow a failure from the click to the database.",
  );
  await expect(page.getByRole("link", { name: "Use it on your project" }).first()).toHaveAttribute(
    "href",
    "/signup",
  );
  await expect(page.getByText("This is where it broke.")).toBeVisible({ timeout: 12_000 });
  await page.getByRole("link", { name: "Try the demo" }).first().click();
  await expect(page).toHaveURL(/\/demo$/);
});

test("the landing graph shows the whole failing path: the root cause is never cut off", async ({
  page,
}) => {
  await page.goto(state.dashboard);
  await page.waitForLoadState("networkidle");
  const canvas = await page.locator(".react-flow").first().boundingBox();
  for (const testId of ["span-node-error"]) {
    const node = await page.getByTestId(testId).first().boundingBox();
    expect(node && canvas).toBeTruthy();
    expect(node!.x).toBeGreaterThanOrEqual(canvas!.x);
    expect(node!.x + node!.width).toBeLessThanOrEqual(canvas!.x + canvas!.width + 1);
  }
  // The first step (the click) is in view too, not cut at the left edge.
  const first = await page
    .locator(".react-flow__node")
    .filter({ hasText: "Submit registration" })
    .first()
    .boundingBox();
  expect(first!.x).toBeGreaterThanOrEqual(canvas!.x);
});

test("the landing page ends with a next step and a footer", async ({ page }) => {
  await page.goto(state.dashboard);
  const end = page.getByRole("region", { name: "Follow your own failures to the root cause." });
  await expect(end.getByRole("link", { name: "Try the demo" })).toHaveAttribute("href", "/demo");
  await expect(end.getByRole("link", { name: "Use it on your project" })).toHaveAttribute(
    "href",
    "/signup",
  );
  const footer = page.getByRole("navigation", { name: "Footer" });
  await expect(footer.getByRole("link", { name: "Docs" })).toHaveAttribute("href", "/docs");
  await expect(footer.getByRole("link", { name: "GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/Burkifa23/DevLens",
  );
});

test("arrow keys reach an off-screen node by panning the graph, not scrolling the canvas", async ({
  page,
}) => {
  // Narrower than the graph at its minimum zoom.
  await page.setViewportSize({ width: 600, height: 900 });
  await page.goto(`${state.dashboard}/demo`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Graph" }).click(); // narrow screens open on the Timeline
  await page.getByTestId("span-node").first().focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  const target = page.getByTestId("span-node-error");
  await expect(target).toBeFocused();
  const canvas = page.locator(".react-flow");
  // The drawing never shifts.
  expect(await canvas.evaluate((el) => el.scrollLeft + el.scrollTop)).toBe(0);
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
  // And starts again after the root cause.
  await expect(panel).toContainText("Step 1 of 5", { timeout: 15_000 });
  // WCAG 2.2.2: moving content can be stopped, and then it stays put.
  await page.getByRole("button", { name: "Stop replay" }).click();
  const stoppedAt = await panel.getByText(/Step \d of 5/).textContent();
  await page.waitForTimeout(3_500);
  await expect(panel.getByText(/Step \d of 5/)).toHaveText(stoppedAt!);
});

test("clicking the landing trace hands control to the visitor, and reduced motion never autoplays", async ({
  page,
  browser,
}) => {
  await page.goto(state.dashboard);
  const panel = page.getByTestId("walk-through");
  await expect(panel).toContainText("Step 2 of 5", { timeout: 10_000 });
  await page.getByRole("button", { name: /^Step 4:/ }).click(); // jump, like in the dashboard
  await page.waitForTimeout(3_500);
  await expect(panel).toContainText("Step 4 of 5"); // no longer playing
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();

  const reduced = await browser.newPage({ reducedMotion: "reduce" });
  await reduced.goto(state.dashboard);
  await reduced.waitForTimeout(3_000);
  // The story, standing still.
  await expect(reduced.getByTestId("walk-through")).toContainText("Step 1 of 5");
  // Plays only when asked.
  await expect(reduced.getByRole("button", { name: "Replay" })).toBeVisible();
  await expect(reduced.getByTestId("span-node-error")).toBeVisible();
  await reduced.close();
});

test("the walk-through moves through the Timeline too, without switching to the graph", async ({
  page,
}) => {
  await page.goto(`${state.dashboard}/demo`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Timeline" }).click();
  await page.getByRole("radio", { name: "Walk through" }).click();
  await expect(page.getByRole("tab", { name: "Timeline" })).toHaveAttribute(
    "aria-selected",
    "true",
  ); // stays put
  const timeline = page.locator("#panel-timeline");
  await expect(timeline.locator('[aria-current="step"]')).toContainText("Submit registration");
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(timeline.locator('[aria-current="step"]')).toContainText("fetch POST /api/register");
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(page.getByRole("tab", { name: "Timeline" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(timeline.locator('[aria-current="step"]')).toContainText(
    "fetch POST /api/register",
    { timeout: 5_000 },
  ); // it plays here too
});

test("the landing hero is the story, not the app: no view or mode switches, no zoom controls", async ({
  page,
}) => {
  await page.goto(state.dashboard);
  await expect(page.getByTestId("walk-through")).toBeVisible(); // Walk through from the first frame
  await expect(page.getByRole("tab", { name: "Timeline" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Explore" })).toHaveCount(0);
  await expect(page.locator(".react-flow__controls")).toHaveCount(0);
  await page.getByRole("button", { name: "How to read this" }).click();
  await expect(page.getByRole("region", { name: "How to read this graph" })).not.toContainText(
    "Shift-click",
  );
});

test("on a phone, the landing shows the step and Stop right above a graph sized to its lanes, with 44px buttons", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.goto(state.dashboard);
  await page.waitForLoadState("networkidle");
  const caption = page.getByText(/^Step \d of 5:/).first();
  await expect(caption).toBeVisible({ timeout: 10_000 });
  const stop = page.getByRole("button", { name: /Stop replay|Replay/ }).first();
  const canvas = page.locator(".react-flow").first();
  const [c, s, g] = await Promise.all([
    caption.boundingBox(),
    stop.boundingBox(),
    canvas.boundingBox(),
  ]);
  expect(c!.y + c!.height).toBeLessThanOrEqual(g!.y); // caption above the graph
  expect(s!.y + s!.height).toBeLessThanOrEqual(g!.y);
  expect(g!.height).toBeLessThanOrEqual(330); // just the lanes, no empty grid
  expect(
    (await page.getByRole("link", { name: "Try the demo" }).first().boundingBox())!.height,
  ).toBeGreaterThanOrEqual(44);
  expect(
    (await page.getByRole("link", { name: "Sign up" }).first().boundingBox())!.height,
  ).toBeGreaterThanOrEqual(44);
  await context.close();
});

test("keyboard shortcuts step through the walk-through, and ? opens the guide", async ({
  page,
}) => {
  await page.goto(`${state.dashboard}/demo`);
  // The shortcut listener exists only once React has hydrated.
  await page.waitForLoadState("networkidle");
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
  await expect(sidebar.getByRole("link", { name: "Overview" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The header marks the section you're in, on every docs page.
  const header = page.getByRole("navigation", { name: "Account" });
  await expect(header.getByRole("link", { name: "Docs" })).toHaveAttribute("aria-current", "page");
  await expect(header.getByRole("link", { name: "Log in" })).not.toHaveAttribute(
    "aria-current",
    "page",
  );
  await page
    .getByRole("navigation", { name: "Previous and next page" })
    .getByRole("link", { name: /Quickstart/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quickstart");
  await expect(
    page.getByText("npm install @devlenshq/sdk-browser @devlenshq/sdk-node"),
  ).toBeVisible();
  await sidebar.getByRole("link", { name: "Troubleshooting" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Troubleshooting");
});

test("the landing page shows each stack's setup right there, and links to the full guide", async ({
  page,
}) => {
  await page.goto(state.dashboard);
  await page.waitForLoadState("networkidle"); // the picker is interactive once React has hydrated
  const stacks = page.getByRole("region", { name: "Connect your stack in minutes" });
  for (const name of [
    "Python",
    "Java / Kotlin",
    ".NET",
    "Go",
    "PHP",
    "Ruby",
    "React",
    "PostgreSQL",
  ]) {
    await expect(stacks.getByText(name, { exact: true })).toBeVisible();
  }
  await expect(stacks.getByRole("radio", { name: "Next.js" })).toBeChecked();
  await expect(
    stacks.getByText("npm install @devlenshq/sdk-browser @devlenshq/sdk-node"),
  ).toBeVisible();
  // The visible label, as a user would.
  await stacks.getByText("Java / Kotlin", { exact: true }).click();
  await expect(stacks.getByRole("radio", { name: "Java / Kotlin" })).toBeChecked();
  await expect(
    stacks.getByText("java -javaagent:opentelemetry-javaagent.jar -jar my-api.jar"),
  ).toBeVisible();
  await expect(
    stacks.getByText(/OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=".*\/api\/otlp\/v1\/traces"/),
  ).toBeVisible();
  await stacks.getByRole("link", { name: "Full setup guide" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Connect a backend");
});

test("the landing page hands DevLens to your agent: a setup prompt to copy, and the MCP command", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(state.dashboard);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /Ask your agent/ }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    `${state.dashboard}/docs/quickstart`,
  );
  const agent = page.getByRole("region", { name: "Hand it to your agent" });
  await expect(
    agent.getByText(/claude mcp add devlens .* -- npx -y @devlenshq\/mcp/),
  ).toBeVisible();
  await expect(agent.getByText("list_failed_traces")).toBeVisible();
  await expect(agent.getByRole("link", { name: /one config entry/ })).toHaveAttribute(
    "href",
    "/docs/ai-agents",
  );
});

test("on a phone, a trace opens on the Timeline (a vertical list), with the graph one tap away", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${state.dashboard}/demo`);
  await expect(page.getByRole("tab", { name: "Timeline" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByRole("tab", { name: "Graph" }).click();
  await expect(page.getByTestId("span-node-error")).toBeVisible();
});

test("Connect a backend copies a setup prompt for your agent, for the chosen stack, without the secret key", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${state.dashboard}/docs/other-languages`);
  await page.waitForLoadState("networkidle");
  await page.getByText("Java / Kotlin", { exact: true }).click();
  await page.getByRole("button", { name: /^Set up with your agent/ }).click();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain("Set up DevLens tracing in this project (backend: Java / Kotlin)");
  expect(prompt).toContain("java -javaagent:opentelemetry-javaagent.jar");
  expect(prompt).toContain("<your sk_ secret key>");
  expect(prompt).not.toMatch(/sk_[0-9a-f]{32}/);
});

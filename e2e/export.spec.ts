/**
 * "Copy … for AI" and "Download JSON" in a real browser (Task 11 Step 1b): both call the
 * same authenticated context endpoint with the current selection, use its answer unchanged,
 * never leak the user's data, and never hand over stale context after an error.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openDuplicateRegistrationTrace } from "./helpers";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

/** The JSON block at the end of the copied Markdown prompt. */
function jsonInPrompt(markdown: string): unknown {
  const fences = [...markdown.matchAll(/^(`{3,})json\n([\s\S]*?)\n\1$/gm)];
  expect(fences, "the prompt has one JSON block").toHaveLength(1);
  return JSON.parse(fences[0]![2]!);
}

// The Windows clipboard turns "\n" into "\r\n"; normalise so the text compares the same on every
// OS.
const clipboard = async (page: Page) =>
  (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");

/**
 * Clicks Copy (labelled with what it copies), checks which context URL it requested, and returns
 * the clipboard text.
 */
async function copy(page: Page, spans?: string) {
  const request = page.waitForRequest((r) => r.url().includes("/context?"));
  await page
    .getByRole("button", { name: spans ? "Copy 1 span for AI" : "Copy failing path for AI" })
    .click();
  const url = new URL((await request).url());
  expect(url.searchParams.get("format")).toBe("markdown");
  expect(url.searchParams.get("spans")).toBe(spans ?? null);
  await expect(page.getByRole("status").filter({ hasText: "Context copied" })).toBeVisible();
  return clipboard(page);
}

/** Clicks Download and returns the downloaded file's parsed JSON. */
async function download(page: Page) {
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON" }).click();
  return JSON.parse(readFileSync((await (await event).path())!, "utf8"));
}

test("copy and download match the context endpoint, for the default export and a selection", async ({
  page,
}) => {
  const email = `export-${Date.now()}@test.dev`;
  await openDuplicateRegistrationTrace(page, email);
  const contextUrl = `${page.url().replace("/projects/", "/api/projects/")}/context`;

  // No selection: the failing path.
  const expected = await (await page.request.get(contextUrl)).json();
  const copied = await copy(page);
  expect(jsonInPrompt(copied)).toEqual(expected);
  expect(await download(page)).toEqual(expected);
  expect(expected.failure.source).toContain("services/registration.ts");
  // Provenance kept.
  expect(expected.spans.every((s: { ingestSource?: string }) => s.ingestSource)).toBe(true);
  expect(copied).not.toContain(email);

  // Clicking a span only inspects it: the export stays the failing path.
  await page.getByTestId("span-node-error").click();
  await expect(page.getByRole("button", { name: "Copy failing path for AI" })).toBeVisible();

  // One shift-clicked span: only that span, and the same answer as asking the endpoint directly.
  await page.getByTestId("span-node-error").click({ modifiers: ["Shift"] });
  const spanId = (await page.request.get(contextUrl).then((r) => r.json())).failure
    .spanId as string;
  const selected = await (await page.request.get(`${contextUrl}?spans=${spanId}`)).json();
  expect(selected.spans).toHaveLength(1);
  expect(jsonInPrompt(await copy(page, spanId))).toEqual(selected);
  expect(await download(page)).toEqual(selected);
});

test("401 and 404 show an error and never copy stale context", async ({ page, context }) => {
  await openDuplicateRegistrationTrace(page, `stale-${Date.now()}@test.dev`);
  await page.evaluate(() => navigator.clipboard.writeText("SENTINEL"));
  const copyButton = page.getByRole("button", { name: "Copy failing path for AI" });

  // Session gone (signed out elsewhere): a real 401 from the server.
  await context.clearCookies();
  await copyButton.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Your session has expired" }),
  ).toBeVisible();
  expect(await clipboard(page)).toBe("SENTINEL");
  let downloaded = false;
  page.on("download", () => (downloaded = true));
  await page.getByRole("button", { name: "Download JSON" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Your session has expired" }),
  ).toBeVisible();
  expect(downloaded).toBe(false);

  // Trace gone or not yours: the server's 404.
  await page.route("**/context?**", (route) =>
    route.fulfill({ status: 404, json: { error: "Trace not found" } }),
  );
  await copyButton.click();
  await expect(page.getByRole("status").filter({ hasText: "no longer exists" })).toBeVisible();
  expect(await clipboard(page)).toBe("SENTINEL");
});

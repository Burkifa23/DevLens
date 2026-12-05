/**
 * Trace propagation across origins, in a real browser with real CORS (Task 11 Step 1b).
 * The page on :3102 runs the browser SDK with only http://localhost:3103 approved in traceOrigins.
 * Same-origin correlation is covered by debug-flow.spec.ts (the demo calls its own API).
 */
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { loginToDashboard, spansDelivered, state } from "./helpers";

/** The helpers e2e/fixtures/page.ts puts on the fixture page's window. */
type FixtureWindow = Window & {
  call: (name: string, url: string, init?: RequestInit) => Promise<number | "network-error">;
  callWithRequest: (name: string, url: string) => Promise<number>;
};

type LogEntry = {
  method: string;
  path: string;
  host: string;
  traceparent?: string;
  xDemo?: string;
};
const apiLog = async (request: APIRequestContext, pathname: string) =>
  ((await (await request.get(`${state.fixtureApi}/__log`)).json()) as LogEntry[]).filter(
    (e) => e.path === pathname,
  );

/**
 * Runs `call(name, url, init)` on the fixture page and waits for its spans to reach the dashboard.
 */
async function call(page: Page, name: string, url: string, init?: RequestInit) {
  await page.goto(state.fixtureApp);
  const delivered = spansDelivered(page);
  const status = await page.evaluate(([n, u, i]) => (window as FixtureWindow).call(n, u, i), [
    name,
    url,
    init,
  ] as const);
  await delivered;
  return status;
}

const TRACEPARENT = /^00-([0-9a-f]{32})-[0-9a-f]{16}-01$/;

test("an approved cross-origin API receives traceparent and its span joins the browser trace", async ({
  page,
  request,
}) => {
  expect(
    await call(page, "Call approved API", `${state.fixtureApi}/allow`, { method: "POST" }),
  ).toBe(200);
  const [post] = (await apiLog(request, "/allow")).filter((e) => e.method === "POST");
  const traceId = post!.traceparent!.match(TRACEPARENT)![1]!;

  // The id the API received is the stored trace's id: correlation, not just a header.
  await loginToDashboard(page);
  await page.goto(`${state.dashboard}/projects/${state.projectId}/traces/${traceId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Call approved API");
  await expect(page.getByTestId("span-node").filter({ hasText: "fetch POST" })).toBeVisible();
});

test("a Request object keeps its own headers and still gets traceparent", async ({
  page,
  request,
}) => {
  await page.goto(state.fixtureApp);
  const delivered = spansDelivered(page);
  expect(
    await page.evaluate(
      (u) => (window as FixtureWindow).callWithRequest("Call with Request", u),
      `${state.fixtureApi}/allow?r=1`,
    ),
  ).toBe(200);
  await delivered;
  const posts = (await apiLog(request, "/allow")).filter(
    (e) => e.method === "POST" && e.xDemo === "kept",
  );
  expect(posts).toHaveLength(1);
  expect(posts[0]!.traceparent).toMatch(TRACEPARENT);
});

test("a preflight that refuses traceparent is a browser-only network failure, not retried", async ({
  page,
  request,
}) => {
  expect(await call(page, "Call denied API", `${state.fixtureApi}/deny`)).toBe("network-error");
  const hits = await apiLog(request, "/deny");
  // Blocked by the browser, and no retry without the header.
  expect(hits.map((h) => h.method)).toEqual(["OPTIONS"]);

  await loginToDashboard(page);
  await page.goto(
    `${state.dashboard}/projects/${state.projectId}?q=${encodeURIComponent("Call denied API")}`,
  );
  await page
    .getByRole("table")
    .getByRole("link", { name: "Call denied API" })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/traces\//);
  await expect(page.getByRole("main")).toContainText("Failed");
  // Only the root: the fetch span is the failure.
  await expect(page.getByTestId("span-node")).toHaveCount(1);
  await expect(page.getByTestId("span-node-error")).toContainText("fetch GET");
});

test("an unapproved origin gets no traceparent, and its request still succeeds", async ({
  page,
  request,
}) => {
  expect(await call(page, "Call unapproved API", "http://127.0.0.1:3103/plain")).toBe(200);
  const [hit] = await apiLog(request, "/plain");
  expect(hit).toMatchObject({ method: "GET", host: "127.0.0.1:3103" });
  expect(hit!.traceparent).toBeUndefined();
});

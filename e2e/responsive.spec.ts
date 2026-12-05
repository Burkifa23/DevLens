/**
 * Responsive layout: every page, signed out and signed in, at five widths from a small phone to
 * a desktop, must fit its width. A page that scrolls sideways means something (a long word, a
 * table, a code block, a fixed-width box) broke out of the layout. The failure message names the
 * widest offending elements, so the fix is easy to find.
 */
import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { loginToDashboard, state } from "./helpers";

const WIDTHS = [320, 390, 768, 1024, 1440];
const PUBLIC_PAGES = [
  "/",
  "/demo",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password?token=x",
  "/docs",
  "/docs/quickstart",
  "/docs/other-languages",
  "/docs/reading-a-trace",
  "/docs/ai-agents",
  "/docs/security",
  "/docs/troubleshooting",
  "/no-such-page",
];

const hex = (bytes: number) => randomBytes(bytes).toString("hex");

/**
 * Sends one failed trace (browser → server → database) with long, real-looking names, and returns
 * its id.
 */
async function seedFailedTrace(page: Page): Promise<string> {
  const traceId = hex(16);
  const [root, http, db] = [hex(8), hex(8), hex(8)];
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const spans = [
    {
      id: root,
      traceId,
      name: "Submit registration with a deliberately long action name",
      kind: "browser",
      startTime: at(0),
      durationMs: 130,
      status: "error",
      attributes: {},
    },
    {
      id: http,
      traceId,
      parentSpanId: root,
      name: "POST /api/registrations/organisation-administrators",
      kind: "http",
      startTime: at(5),
      durationMs: 120,
      status: "ok",
      attributes: {
        method: "POST",
        path: "/api/registrations/organisation-administrators",
        httpStatus: 409,
      },
    },
    {
      id: db,
      traceId,
      parentSpanId: http,
      name: "OrganisationAdministrator.create",
      kind: "database",
      startTime: at(10),
      durationMs: 100,
      status: "error",
      errorMessage:
        "P2002: Unique constraint failed on the constraint: `OrganisationAdministrator_email_organisationId_key`",
      source: {
        file: "apps/demo-app/services/organisation/administrators/registration-service.ts",
        line: 214,
      },
      attributes: { model: "OrganisationAdministrator", operation: "create" },
    },
  ];
  const res = await page.request.post(`${state.dashboard}/api/ingest`, {
    headers: { "content-type": "text/plain" },
    data: JSON.stringify({ key: state.secretKey, spans }),
  });
  expect(res.status()).toBe(202);
  return traceId;
}

/** Fails with the offending elements when the page is wider than the viewport. */
async function expectNoSidewaysScroll(page: Page, path: string, width: number) {
  const overflow = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        // Ignore content inside its own scroll box (code blocks, tables, the graph canvas).
        let parent = el.parentElement;
        while (parent && parent !== document.body) {
          const o = getComputedStyle(parent).overflowX;
          if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return false;
          parent = parent.parentElement;
        }
        return r.width > 0 && r.right > limit + 1;
      })
      .slice(0, 5)
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} (right ${Math.round(el.getBoundingClientRect().right)})`,
      );
    return { scrollWidth: document.documentElement.scrollWidth, limit, offenders };
  });
  expect(
    overflow.scrollWidth,
    `${path} at ${width}px scrolls sideways: ${overflow.offenders.join("; ")}`,
  ).toBeLessThanOrEqual(overflow.limit);
}

for (const width of WIDTHS) {
  test(`every page fits ${width}px wide`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    for (const path of PUBLIC_PAGES) {
      await page.goto(`${state.dashboard}${path}`);
      await expectNoSidewaysScroll(page, path, width);
    }

    const traceId = await seedFailedTrace(page);
    await loginToDashboard(page);
    const signedIn = [
      "/projects",
      `/projects/${state.projectId}`,
      `/projects/${state.projectId}/settings`,
      "/docs",
      `/projects/${state.projectId}/traces/${traceId}`, // last: the checks below continue on it
    ];
    for (const path of signedIn) {
      await page.goto(`${state.dashboard}${path}`);
      await expectNoSidewaysScroll(page, path, width);
    }
    // The trace page's timeline and guide too, not just the graph.
    await page.getByRole("tab", { name: "Timeline" }).click();
    await page.getByRole("button", { name: "How to read this" }).click();
    await expectNoSidewaysScroll(page, "trace (timeline + guide)", width);
  });
}

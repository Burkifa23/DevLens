/**
 * Email verification and password reset in a real browser. The dashboard runs with
 * EMAIL_OUTBOX_DIR, so each email is a JSON file in e2e/.email-outbox/; the tests open the link
 * from it, as a user would from their inbox.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { state } from "./helpers";

const OUTBOX = path.join("e2e", ".email-outbox");
const ANSWER = "If an account uses that address, we've sent a link. It works for one hour.";

/** Every email sent to `to` so far, oldest first. */
function emailsTo(to: string): Array<{ to: string; text: string }> {
  let files: string[];
  try {
    files = readdirSync(OUTBOX).sort();
  } catch {
    return []; // no email sent yet: the folder doesn't exist
  }
  return files
    .map((f) => JSON.parse(readFileSync(path.join(OUTBOX, f), "utf8")))
    .filter((e) => e.to === to);
}

/** The link in the newest email to `to`, waiting for it to arrive. */
async function linkFor(to: string, count = 1): Promise<string> {
  await expect.poll(() => emailsTo(to).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(count);
  return emailsTo(to)
    .at(-1)!
    .text.match(/http\S+token=\S+/)![0];
}

async function signUp(page: Page, email: string, password = "first-password-1") {
  await page.goto(`${state.dashboard}/signup`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

test("sign up, confirm the email from the link, and the banner goes", async ({ page }) => {
  const email = `confirm-${Date.now()}@devlens.test`;
  await signUp(page, email);
  await expect(page.getByText("Confirm your email")).toBeVisible();
  const link = await linkFor(email);
  // Built from APP_URL.
  expect(link.startsWith(`${state.dashboard}/verify-email?token=`)).toBe(true);
  // A mail scanner opening the link must not confirm the account: only the button does.
  expect((await page.request.get(link)).ok()).toBe(true);
  await page.goto(`${state.dashboard}/projects`);
  await expect(page.getByText("Confirm your email")).toBeVisible();
  await page.goto(link);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page.getByRole("heading", { name: "Email confirmed" })).toBeVisible();
  await page.goto(`${state.dashboard}/projects`);
  await expect(page.getByText("Confirm your email")).toHaveCount(0);
});

test("forgot password: the link sets a new password, ends old sessions, and works once", async ({
  page,
  browser,
}) => {
  const email = `reset-${Date.now()}@devlens.test`;
  await signUp(page, email); // context A stays logged in with the old password

  const other = await browser.newContext();
  const b = await other.newPage();
  await b.goto(`${state.dashboard}/login`);
  await b.getByRole("link", { name: "Forgot password?" }).click();
  await b.waitForURL(/\/forgot-password$/);
  await b.waitForLoadState("networkidle"); // the form is interactive once React has hydrated
  await b.getByLabel("Email").fill(email);
  await b.getByRole("button", { name: "Send reset link" }).click();
  await expect(b.getByText(ANSWER)).toBeVisible();

  const link = await linkFor(email, 2); // the confirm email came first
  await b.goto(link);
  await b.waitForLoadState("networkidle");
  await b.getByLabel("New password").fill("a-brand-new-pw");
  await b.getByRole("button", { name: "Set new password" }).click();
  await expect(b).toHaveURL(/\/login\?reset=1$/);
  await expect(b.getByText("Password changed. Log in with your new password.")).toBeVisible();

  await page.goto(`${state.dashboard}/projects`);
  await expect(page).toHaveURL(/\/login/); // the old session ended

  await b.getByLabel("Email").fill(email);
  await b.getByLabel("Password").fill("a-brand-new-pw");
  await b.getByRole("button", { name: "Log in" }).click();
  await expect(b).toHaveURL(/\/projects$/);

  await b.goto(link);
  await expect(b.getByText("This link has expired or was already used")).toBeVisible();
  await other.close();
});

test("forgot password answers the same for an unknown address, and sends nothing", async ({
  page,
}) => {
  const email = `nobody-${Date.now()}@devlens.test`;
  await page.goto(`${state.dashboard}/forgot-password`);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(ANSWER)).toBeVisible();
  await page.waitForTimeout(500);
  expect(emailsTo(email)).toHaveLength(0);
});

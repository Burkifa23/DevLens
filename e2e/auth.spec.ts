/**
 * The login flow's protections, in real browsers: "Log out everywhere" ends sessions on other
 * devices, repeated wrong passwords are slowed down, and GitHub login stays hidden until its
 * OAuth app is configured.
 */
import { expect, test, type Browser } from "@playwright/test";
import { state } from "./helpers";

/**
 * Signs up a fresh account in a new browser (its own cookies), so these tests never lock the shared
 * e2e user.
 */
async function freshAccount(browser: Browser, email: string, password: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${state.dashboard}/signup`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  return page;
}

async function logIn(browser: Browser, email: string, password: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${state.dashboard}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  return page;
}

test("Log out everywhere ends the session in every other browser too", async ({ browser }) => {
  const email = `everywhere-${Date.now()}@test.dev`;
  const laptop = await freshAccount(browser, email, "correct horse 1");
  const phone = await logIn(browser, email, "correct horse 1");
  await expect(phone).toHaveURL(/\/projects$/);

  await laptop.goto(`${state.dashboard}/account`);
  await expect(laptop.getByRole("main").getByText(email, { exact: true })).toBeVisible();
  await laptop.getByRole("button", { name: "Log out everywhere" }).click();
  await expect(laptop).toHaveURL(/\/login$/);

  // The other browser still has its cookie, but the cookie is no longer accepted.
  await phone.goto(`${state.dashboard}/projects`);
  await expect(phone).toHaveURL(/\/login/);
});

test("five wrong passwords lock that account for a while, with a clear message", async ({
  browser,
}) => {
  const email = `locked-${Date.now()}@test.dev`;
  await (await freshAccount(browser, email, "correct horse 1")).context().close();
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${state.dashboard}/login`);
  /** Submits the form and waits for the server action's answer, so every attempt really counts. */
  const attempt = async (password: string) => {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    const answered = page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/login",
    );
    await page.getByRole("button", { name: "Log in" }).click();
    await answered;
  };
  for (let i = 0; i < 5; i++) {
    await attempt(`wrong password ${i}`);
    await expect(page.getByText("don't match an account")).toBeVisible();
  }
  // Even the right password is refused now, and the message says why.
  await attempt("correct horse 1");
  await expect(page.getByText("Too many attempts for this account")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("GitHub login is hidden until its OAuth app is configured", async ({ page }) => {
  await page.goto(`${state.dashboard}/login`);
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toHaveCount(0);
});

/**
 * Sending email (lib/email.ts): Resend when a key is set, the outbox folder in dev and e2e, one
 * log line (no address) otherwise; it never throws. Links come from APP_URL, never request headers.
 */
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { appUrl, resetEmail, sendEmail, verificationEmail, type Email } from "@/lib/email";

const mail: Email = {
  to: "you@example.com",
  subject: "Hi",
  text: "link https://x.test/a",
  html: "<p>link</p>",
};
afterEach(() => vi.unstubAllGlobals());

test("with a key: POSTs to Resend from the DevLens address", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  expect(await sendEmail(mail, { RESEND_API_KEY: "re_test" })).toBe("sent");
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("https://api.resend.com/emails");
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer re_test");
  const body = JSON.parse(init.body);
  expect(body.to).toEqual(["you@example.com"]);
  expect(body.from).toBe("DevLens <noreply@devlenshq.dev>");
  expect(body).toMatchObject({ subject: "Hi", text: mail.text, html: mail.html });
});

test("a Resend error or a network failure gives 'failed' and never throws", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("no", { status: 500 })));
  expect(await sendEmail(mail, { RESEND_API_KEY: "re_test" })).toBe("failed");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  expect(await sendEmail(mail, { RESEND_API_KEY: "re_test" })).toBe("failed");
});

test("without a key but with an outbox folder: writes the email there", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "outbox-"));
  expect(await sendEmail(mail, { EMAIL_OUTBOX_DIR: dir })).toBe("outbox");
  const files = readdirSync(dir);
  expect(files).toHaveLength(1);
  expect(JSON.parse(readFileSync(path.join(dir, files[0]), "utf8"))).toMatchObject({
    to: "you@example.com",
    text: mail.text,
  });
});

test("with neither: one warning that names no address", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(await sendEmail(mail, {})).toBe("not-configured");
  expect(warn).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(warn.mock.calls)).not.toContain("you@example.com");
  warn.mockRestore();
});

test("links are built from APP_URL", () => {
  expect(appUrl("/reset-password?token=x", { APP_URL: "https://devlenshq.dev" })).toBe(
    "https://devlenshq.dev/reset-password?token=x",
  );
});

test("the two emails carry the link; the reset one says it lasts one hour", () => {
  const link = "https://devlenshq.dev/reset-password?token=abc";
  const reset = resetEmail("you@example.com", link);
  expect(reset.subject).toBe("Reset your DevLens password");
  expect(reset.text).toContain(link);
  expect(reset.text).toContain("one hour");
  const verify = verificationEmail(
    "you@example.com",
    "https://devlenshq.dev/verify-email?token=abc",
  );
  expect(verify.subject).toBe("Confirm your email for DevLens");
  expect(verify.html).toContain("https://devlenshq.dev/verify-email?token=abc");
});

test("a Resend request that stalls is given up after the timeout, so sign-up can't hang", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
        ),
    ),
  );
  const started = Date.now();
  expect(await sendEmail(mail, { RESEND_API_KEY: "re_test" }, 50)).toBe("failed");
  expect(Date.now() - started).toBeLessThan(2000);
});

test("in production, a Resend key without APP_URL sends nothing rather than localhost links", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await sendEmail(mail, { RESEND_API_KEY: "re_test", NODE_ENV: "production" })).toBe(
    "not-configured",
  );
  expect(fetchMock).not.toHaveBeenCalled();
  expect(JSON.stringify(error.mock.calls)).not.toContain("you@example.com");
  error.mockRestore();
});

test("a refused email logs Resend's reason, without any email address in it", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            statusCode: 400,
            name: "validation_error",
            message: 'Invalid `from` field: "noreply@devlenshq.dev" for you@example.com',
          }),
          {
            status: 400,
          },
        ),
    ),
  );
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await sendEmail(mail, { RESEND_API_KEY: "re_test" })).toBe("failed");
  const logged = JSON.stringify(error.mock.calls);
  expect(logged).toContain("HTTP 400");
  expect(logged).toContain("validation_error");
  expect(logged).toContain("Invalid `from` field");
  expect(logged).not.toContain("you@example.com");
  expect(logged).not.toContain("noreply@devlenshq.dev");
  error.mockRestore();
});

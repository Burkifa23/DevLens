import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Sending DevLens's account emails (confirm your email, reset your password).
 *
 * - With `RESEND_API_KEY`: one HTTP request to Resend's API (no SDK: it would only wrap this
 *   fetch).
 * - Without it, with `EMAIL_OUTBOX_DIR` (local dev and e2e): the email is written there as JSON, so
 *   tests can open the link and nothing depends on the network.
 * - With neither: one warning, and nothing is sent.
 *
 * It never throws and never logs an address or a link: an email problem must not break sign-up or
 * login, and links are keys to accounts.
 */

/** Settings read from the environment; a parameter so tests can pass their own. */
type Env = Record<string, string | undefined>;

/** One email: the plain-text and HTML versions carry the same words and the same link. */
export type Email = { to: string; subject: string; text: string; html: string };

/** How long to wait for Resend before giving up: sign-up and Forgot password wait on the send. */
export const EMAIL_TIMEOUT_MS = 5000;

/**
 * Resend's own reason for refusing an email (e.g. ` (validation_error: Invalid \`from\` field…)`),
 * so the log says what to fix, not only the status. Email addresses are hidden, because logs
 * never hold personal data, and the message is cut to 200 characters. Empty if the body isn't
 * Resend's JSON error.
 */
async function resendReason(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { name?: unknown; message?: unknown };
    const text = [body.name, body.message]
      .filter((v): v is string => typeof v === "string")
      .join(": ");
    return text ? ` (${text.replace(/[^\s"'<>()]+@[^\s"'<>()]+/g, "[email]").slice(0, 200)})` : "";
  } catch {
    return "";
  }
}

/** The sender when `EMAIL_FROM` isn't set: the verified Resend domain. */
const DEFAULT_FROM = "DevLens <noreply@devlenshq.dev>";

/**
 * Sends `email` the configured way (see the module comment) and says which way it went. Resend
 * gets `timeoutMs` to answer. In production, a key without `APP_URL` (or `AUTH_URL`) sends
 * nothing: the links would point at localhost.
 */
export async function sendEmail(
  email: Email,
  env: Env = process.env,
  timeoutMs: number = EMAIL_TIMEOUT_MS,
): Promise<"sent" | "outbox" | "not-configured" | "failed"> {
  try {
    if (env.RESEND_API_KEY) {
      if (env.NODE_ENV === "production" && !env.APP_URL && !env.AUTH_URL) {
        console.error(
          "[email] not sent: set APP_URL, so links point at this DevLens and not at localhost",
        );
        return "not-configured";
      }
      const res = await fetch("https://api.resend.com/emails", {
        signal: AbortSignal.timeout(timeoutMs),
        method: "POST",
        headers: {
          authorization: `Bearer ${env.RESEND_API_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM || DEFAULT_FROM,
          to: [email.to],
          subject: email.subject,
          text: email.text,
          html: email.html,
        }),
      });
      if (res.ok) return "sent";
      console.error(
        `[email] Resend refused the email: HTTP ${res.status}${await resendReason(res)}`,
      );
      return "failed";
    }
    if (env.EMAIL_OUTBOX_DIR) {
      await mkdir(env.EMAIL_OUTBOX_DIR, { recursive: true });
      const file = path.join(
        env.EMAIL_OUTBOX_DIR,
        `${Date.now()}-${randomBytes(4).toString("hex")}.json`,
      );
      await writeFile(file, JSON.stringify(email, null, 2));
      return "outbox";
    }
    console.warn("[email] not sent: RESEND_API_KEY is not set");
    return "not-configured";
  } catch (e) {
    console.error(`[email] sending failed: ${e instanceof Error ? e.name : "error"}`);
    return "failed";
  }
}

/**
 * An absolute link into DevLens, built from `APP_URL` (the address users know, e.g.
 * https://devlenshq.dev). Never from the request's Host header: anyone can send a request with
 * `Host: evil.example`, and the victim would then get a genuine email whose link leads to the
 * attacker's site ("reset-link poisoning").
 */
export function appUrl(pathAndQuery: string, env: Env = process.env): string {
  return new URL(pathAndQuery, env.APP_URL || env.AUTH_URL || "http://localhost:3000").toString();
}

/** Escapes text for HTML (the link is ours, but escaping costs nothing and can't go wrong). */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * A plain, monochrome email: a few sentences, one button-like link, the link written out. No images
 * or tracking.
 */
function build(
  to: string,
  subject: string,
  lines: string[],
  action: string,
  link: string,
  footer: string,
): Email {
  const text = [...lines, "", `${action}: ${link}`, "", footer].join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#111;max-width:480px">
${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("\n")}
<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#111;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${escapeHtml(action)}</a></p>
<p style="color:#555;font-size:13px">Or open this link: ${escapeHtml(link)}</p>
<p style="color:#555;font-size:13px">${escapeHtml(footer)}</p>
</div>`;
  return { to, subject, text, html };
}

/** "Confirm your email for DevLens", sent after sign-up and from the banner's Resend. */
export function verificationEmail(to: string, link: string): Email {
  return build(
    to,
    "Confirm your email for DevLens",
    ["Confirm that this is your email address for DevLens. The link works for 24 hours."],
    "Confirm your email",
    link,
    "If you didn't sign up for DevLens, you can ignore this email.",
  );
}

/** "Reset your DevLens password", sent from Forgot password. */
export function resetEmail(to: string, link: string): Email {
  return build(
    to,
    "Reset your DevLens password",
    [
      "Someone asked to reset the password for your DevLens account. The link works for one hour, once.",
      "Setting a new password logs out every session of the account.",
    ],
    "Set a new password",
    link,
    "If you didn't ask for this, you can ignore this email: your password stays the same.",
  );
}

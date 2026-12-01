# Email: verification and password reset (design)

Date: 2026-12-01 · Status: awaiting approval · Domain: `devlenshq.dev` (Cloudflare) · Provider: Resend

## Why

DevLens accounts with a password have two gaps:

1. **No way back in.** A forgotten password locks the user out for good.
2. **Unproven email addresses, joined to GitHub login.** Sign-up accepts any address without checking it, and GitHub login joins an existing account by email (`findOrCreateGitHubUser` upserts by email). So someone could sign up as `you@gmail.com` with their own password before you ever use DevLens; when you later log in with GitHub, you land in their account, and they still hold its password ("pre-account takeover").

Sending real email from our own domain fixes both: a reset link proves you own the address, and so does a verification link.

## Goals

- **Forgot password:** request a link by email, then set a new password from it.
- **Confirm your email:** sent after sign-up, and resendable from the dashboard.
- **Close the takeover hole:** GitHub login can never join someone into an account whose password was set by a person who hasn't proved they own the address.
- **Work with no network:** local dev and e2e run without a Resend key, and tests can follow the links.

## Non-goals

- Magic-link (passwordless) login.
- Changing an account's email address.
- Blocking unverified users from using DevLens (decided: **soft verification**, option A).
- Marketing or notification emails, and receiving email.
- The Render deployment (on hold; this works locally first).

## Anti-goals: failure even if it works

- Any page or response reveals whether an email is registered.
- A token, password or email address appears in logs in production.
- Links are built from the request's `Host` header. An attacker could then send a victim a genuine reset email whose link points at the attacker's site ("reset-link poisoning").
- An email outage breaks sign-up or login.

## Decisions (made with Albert)

- **Soft verification (A).** Unverified users use DevLens normally and see a "Confirm your email" banner. Verification matters for GitHub linking (below).
- **Approach 1:** call Resend's HTTP API with `fetch`, and keep our own token table. No new npm packages.

## Approaches considered

1. **Resend HTTP API with `fetch`, and our own `EmailToken` table: chosen.** About 20 lines to send. Tokens are stored as hashes, like the API keys. Costs: we own the token logic (expiry, single use, hashing), which is small and testable.
2. **Resend's npm package.** It does the same thing with a new dependency, and only saves the one `fetch`. The project rules say no dependencies the plan doesn't need.
3. **next-auth's Email provider.** It's built for magic-link login and needs database sessions, while we use JWT sessions with `sessionVersion` revocation. It also doesn't cover password reset or verification for password accounts.

## Design

### Data

- `User.emailVerifiedAt DateTime?` (null means unverified). Existing accounts start unverified. Accounts created by GitHub login are verified at creation, because GitHub gives us only a verified primary email.
- `EmailToken` has these fields:
  - `id`
  - `userId` (cascade delete)
  - `purpose` (`verify_email` or `reset_password`)
  - `tokenHash` (unique)
  - `expiresAt`
  - `createdAt`

  The link carries 32 random bytes (base64url); only their SHA-256 is stored. A token works once and is deleted when used. Issuing a new token deletes that user's older tokens for the same purpose, so only the latest link works.
- Expiry: verification 24 hours, reset 1 hour.

### Sending (`lib/email.ts`)

- `sendEmail({ to, subject, text, html })` with three cases:
  - With `RESEND_API_KEY`: `POST https://api.resend.com/emails` from `EMAIL_FROM` (e.g. `DevLens <noreply@devlenshq.dev>`).
  - Without the key, and `EMAIL_OUTBOX_DIR` set (local dev and e2e): write the message as JSON to that folder, so tests can read the link.
  - Without either: log one line saying email isn't configured, with no address and no token.
- A send failure is logged without personal details and never fails sign-up. The forgot-password page still shows its usual "check your inbox" message.
- Links are built from `APP_URL` (e.g. `https://devlenshq.dev`), never from the `Host` header. `requestOrigin()` stays for setup snippets only.
- Emails are plain: a short text version plus a minimal HTML version, no tracking pixels and no images.

### Flows

**Sign-up.** Create the user (as now), issue a `verify_email` token, send "Confirm your email for DevLens", and log in as today.

**Confirm email.** `GET /verify-email?token=…` checks the token and, if it's valid:
- sets `emailVerifiedAt`;
- deletes the token;
- shows "Email confirmed" with a link to projects.

An invalid or expired token shows "This link has expired or was already used" with a resend option for logged-in users. The page doesn't require login.

**Banner.** For logged-in, unverified users on `/projects` and `/account`:

> Confirm your email: we sent a link to you@example.com. **Resend**

Resend is a server action. The note after sending says "Sent".

**Forgot password.**
1. "Forgot password?" on the login page opens `/forgot-password` (an email field). The page always answers: "If an account uses that address, we've sent a link. It works for one hour."
2. If the account exists, a `reset_password` token is sent. This works for unverified and GitHub-only accounts too: receiving the email proves ownership, and a GitHub-only user can add a password this way.
3. `/reset-password?token=…` shows a "new password" form (same rules as sign-up: 10–72 bytes). Opening the page doesn't use the token; only submitting does, so mail scanners that open links can't burn it.
4. On submit:
   - set the new bcrypt hash;
   - set `emailVerifiedAt` (receiving the email proved ownership);
   - bump `sessionVersion`, which logs out every existing session, including any attacker's;
   - delete all of that user's reset tokens;
   - redirect to `/login` with "Password changed. Log in with your new password."

**GitHub login onto an existing account:**
- **Verified account:** join as now.
- **Unverified account with a password:** GitHub has just proved the email is the GitHub user's. So we set `emailVerifiedAt`, clear `passwordHash` (a password set by someone who never proved the address can't be trusted) and bump `sessionVersion`, and the GitHub user is logged in. If that was really their own unconfirmed password account, they can set a password again with Forgot password.

### Abuse limits

These reuse the in-memory pattern of `lib/login-guard.ts`, in a sibling module:
- per email address: 3 emails per 15 minutes;
- per IP: 20 per 15 minutes.

Past a limit, the forgot-password page still shows its usual answer (so it reveals nothing) and sends nothing. Resend on the banner says "Wait a few minutes before sending another."

### Privacy and security notes for the docs

- Resend receives the recipient address and the message. That goes in `/docs/security` and `docs/architecture.md` (auth section).
- Tokens are never logged. The outbox folder is for dev and e2e only and is git-ignored.

## Configuration

New environment variables:
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `APP_URL`
- `EMAIL_OUTBOX_DIR` (dev and e2e only)

Document them in the dashboard README, and add them to `.env.example` once the teammate's uncommitted change to that file is committed (see Open items).

## Testing

- **Unit (database):**
  - tokens: hash stored, not the raw value; expiry; single use; a newer link replaces older ones; wrong purpose rejected;
  - `confirmEmail` and `resetPassword`: the session version is bumped and the email is verified;
  - GitHub joining an unverified account with a password: the password is cleared;
  - the send limits;
  - forgot-password gives the same answer for unknown, known and rate-limited emails;
  - email links use `APP_URL` even when a different `Host` is sent.
- **Unit (no DB):** `sendEmail` picks Resend, the outbox or the "not configured" line; the Resend request body is built correctly (`fetch` stubbed).
- **e2e, using `EMAIL_OUTBOX_DIR`:**
  - sign up, see the banner, open the link from the outbox, and the banner is gone;
  - Forgot password, open the link, set a new password, then the old session is logged out and the new password logs in;
  - an expired or used link shows the right message.

## Left to the builder

- Exact page copy within the tone above, and the HTML email styling (plain and monochrome).
- Whether the banner is a shared component, and where it sits in each layout.
- Migration name.

## Open items

- **`.env.example`:** a teammate has an uncommitted change to it. Add the new variables after it lands, or coordinate with them.
- **Resend domain verification:** Albert adds the DNS records Resend generates for `devlenshq.dev`. Until then, Resend only delivers to the Resend account owner's address. The code doesn't depend on this.

# Email Verification and Password Reset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Password accounts can confirm their email address and reset a forgotten password through links sent with Resend. GitHub login can no longer join someone into an account whose address was never proven.

**Architecture:**
- An `EmailToken` table stores only hashes of single-use link tokens.
- `lib/email.ts` sends through Resend's HTTP API, or writes to a dev/e2e outbox folder.
- `lib/account-email.ts` holds the four flows: send verification, confirm, request reset, reset.
- Thin pages and server actions in `app/(auth)` and a banner component call into it.
- Links are always built from `APP_URL`.

**Tech Stack:** Next.js 16 server actions, Prisma 7 / Neon, next-auth v5 (JWT plus `sessionVersion`), bcryptjs, Vitest, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-01-email-verification-reset-design.md`

## Global Constraints

- No new npm packages. Resend is called with `fetch("https://api.resend.com/emails")`.
- Links use `APP_URL`, never the `Host` or `x-forwarded-*` headers. `requestOrigin()` stays for setup snippets only.
- Tokens are 32 random bytes, base64url, stored as SHA-256 hex. Each works once, and a newer token of the same purpose replaces the older ones.
- Expiry: `verify_email` 24 hours, `reset_password` 1 hour.
- Never log a token, a password or an email address. The "not configured" log line has neither address nor token.
- Forgot password always answers: "If an account uses that address, we've sent a link. It works for one hour." That holds for unknown, known and rate-limited addresses alike.
- Send limits: 3 emails per address and 20 per IP per 15 minutes, in memory, in the same pattern as `lib/login-guard.ts`.
- Password rules are the same as sign-up: at least 10 characters and at most 72 bytes.
- An email failure never fails sign-up or login.
- Soft verification: nothing is blocked for unverified users. They only see a banner.
- TSDoc on every export. A "use server" file may export only async functions, so shared schemas and constants live in `lib/`.
- Don't commit the teammate's uncommitted `.env.example` change. Document the new environment variables in `apps/dashboard/README.md` instead.

## Review Focus

1. **Two submits of one reset link** (a double-click or two tabs): exactly one changes the password, and the other gets "expired or already used". Consumption must be one atomic `deleteMany` on the hash, not a read followed by a delete. Test in Task 1.
2. **Typed address with odd case or spaces** (`"  You@Example.COM "`): forgot password finds the account, and the limits count it as the same address. Test in Task 3.
3. **A reset form opened at 59 minutes and submitted at 61:** rejected. The expiry is checked when the form is submitted, not when the page opens. Test in Task 3.
4. **A verify link opened while logged in as another user:** it confirms the link's owner, not the session's user. Test in Task 3.
5. **A request with a forged `Host: evil.example`:** the emailed link still starts with `APP_URL`. Test in Task 3.

---

### Task 1: Schema and single-use tokens

**Files:**
- Modify: `apps/dashboard/prisma/schema.prisma` (User gets `emailVerifiedAt DateTime?` and `emailTokens EmailToken[]`; a new `enum EmailTokenPurpose { verify_email reset_password }`; a new `model EmailToken`)
- Create: `apps/dashboard/prisma/migrations/<timestamp>_email_tokens/migration.sql` (via `prisma migrate dev --name email_tokens --create-only`, then review it)
- Create: `apps/dashboard/lib/email-tokens.ts`
- Test: `apps/dashboard/test/email-tokens.test.ts`

The `EmailToken` model has these fields:
- `id String @id @default(cuid())`
- `userId` (relation to User, `onDelete: Cascade`, `@@index([userId, purpose])`)
- `purpose EmailTokenPurpose`
- `tokenHash String @unique`
- `expiresAt DateTime`
- `createdAt DateTime @default(now())`

`resetDb` already truncates `"User" CASCADE`, which empties this table too.

**Interfaces:**
- Produces:
  - `type EmailTokenPurpose = "verify_email" | "reset_password"`, re-exported from the generated client.
  - `TOKEN_TTL_MS: Record<EmailTokenPurpose, number>`: `24 * 60 * 60_000` and `60 * 60_000`.
  - `hashToken(token: string): string`, giving SHA-256 hex.
  - `issueToken(userId: string, purpose: EmailTokenPurpose, now = new Date()): Promise<string>`. It deletes this user's tokens of the same purpose, then creates the new one, in one transaction, and returns the raw token.
  - `peekToken(token: string, purpose: EmailTokenPurpose, now = new Date()): Promise<{ userId: string } | null>`. It only checks the token and consumes nothing; the reset page uses it to decide whether to show the form.
  - `consumeToken(token: string, purpose: EmailTokenPurpose, now = new Date()): Promise<{ userId: string } | null>`. It looks up the row by hash, purpose and `expiresAt > now`, then runs `deleteMany({ where: { id, tokenHash } })` and returns the user only when `count === 1`. Of two simultaneous calls, only one wins.

- [x] **Step 1: Write the failing tests** in `test/email-tokens.test.ts`:

```ts
test("stores only the hash of the token", async () => {
  const token = await issueToken(userId, "verify_email");
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const rows = await prisma.emailToken.findMany();
  expect(rows).toHaveLength(1);
  expect(rows[0].tokenHash).toBe(hashToken(token));
  expect(JSON.stringify(rows)).not.toContain(token);
});
test("a token works once", async () => {
  const token = await issueToken(userId, "reset_password");
  expect(await consumeToken(token, "reset_password")).toEqual({ userId });
  expect(await consumeToken(token, "reset_password")).toBeNull();
});
test("two simultaneous uses: exactly one wins", async () => {
  const token = await issueToken(userId, "reset_password");
  const results = await Promise.all([consumeToken(token, "reset_password"), consumeToken(token, "reset_password")]);
  expect(results.filter(Boolean)).toHaveLength(1);
});
test("expires after 24 h (verify) and 1 h (reset)", async () => {
  const t0 = new Date("2026-12-01T10:00:00Z");
  const v = await issueToken(userId, "verify_email", t0);
  const r = await issueToken(userId, "reset_password", t0);
  expect(await peekToken(r, "reset_password", new Date(t0.getTime() + 59 * 60_000))).toEqual({ userId });
  expect(await consumeToken(r, "reset_password", new Date(t0.getTime() + 61 * 60_000))).toBeNull();
  expect(await consumeToken(v, "verify_email", new Date(t0.getTime() + 25 * 3600_000))).toBeNull();
});
test("a newer link replaces older ones of the same purpose only", async () => {
  const old = await issueToken(userId, "reset_password");
  const verify = await issueToken(userId, "verify_email");
  const fresh = await issueToken(userId, "reset_password");
  expect(await consumeToken(old, "reset_password")).toBeNull();
  expect(await consumeToken(fresh, "reset_password")).toEqual({ userId });
  expect(await consumeToken(verify, "verify_email")).toEqual({ userId });
});
test("the wrong purpose is rejected", async () => {
  const token = await issueToken(userId, "verify_email");
  expect(await consumeToken(token, "reset_password")).toBeNull();
  expect(await peekToken("not-a-token", "verify_email")).toBeNull();
});
```

`beforeEach` creates `userId` with `prisma.user.create({ data: { email: "a@b.co", passwordHash: "x" } })`.

- [x] **Step 2: Run them and watch them fail.** Run `npx pnpm --filter dashboard exec vitest run test/email-tokens.test.ts`. Expected: FAIL (module not found).
- [x] **Step 3: Add the schema and migration.** Run `npx pnpm --filter dashboard exec prisma migrate dev --name email_tokens`. Check that the SQL only adds the column, the enum, the table and its indexes. Then apply it to the test database the way `test/global-setup.ts` does (`prisma migrate deploy`).
- [x] **Step 4: Implement `lib/email-tokens.ts`** with the interfaces above. Use `randomBytes(32).toString("base64url")` and `createHash("sha256")`.
- [x] **Step 5: Run the tests.** Expected: 6 passed.
- [x] **Step 6: Commit:** `feat(auth): single-use hashed email tokens`.

---

### Task 2: Sending, links and limits

**Files:**
- Create: `apps/dashboard/lib/email.ts`, `apps/dashboard/lib/email-guard.ts`
- Modify: `.gitignore` (add `.email-outbox/`)
- Test: `apps/dashboard/test/email.test.ts`, `apps/dashboard/test/email-guard.test.ts`

**Interfaces:**
- Produces from `lib/email.ts`:
  - `type Email = { to: string; subject: string; text: string; html: string }`.
  - `sendEmail(email: Email, env = process.env): Promise<"sent" | "outbox" | "not-configured" | "failed">`. There are three paths:
    - With `RESEND_API_KEY`: POST JSON `{ from: env.EMAIL_FROM ?? "DevLens <noreply@devlenshq.dev>", to: [email.to], subject, text, html }` with `Authorization: Bearer <key>`. A response other than 2xx, or a thrown error, gives `"failed"`, plus one log line with the status only.
    - Otherwise, with `EMAIL_OUTBOX_DIR`: write `<dir>/<Date.now()>-<random>.json` holding the `Email`. Gives `"outbox"`.
    - Otherwise: `console.warn("[email] not sent: RESEND_API_KEY is not set")`. Gives `"not-configured"`.
    - It never throws.
  - `appUrl(path: string, env = process.env): string` builds `new URL(path, env.APP_URL ?? env.AUTH_URL ?? "http://localhost:3000").toString()`.
  - `verificationEmail(to: string, link: string): Email`, with subject "Confirm your email for DevLens".
  - `resetEmail(to: string, link: string): Email`, with subject "Reset your DevLens password". The text says the link works for one hour, and that you can ignore the email if you didn't ask for it.
  - Both emails are plain text plus minimal inline-styled HTML: no images, no tracking, and the link written out in full.
- Produces from `lib/email-guard.ts`:
  - `EMAILS_PER_ADDRESS = 3`, `EMAILS_PER_IP = 20`, `EMAIL_WINDOW_MS = 15 * 60_000`.
  - `emailAllowed(address: string, ip: string, now = Date.now()): boolean`. It checks and records together: a send that's allowed counts toward both limits.
  - `resetEmailGuard(): void`, for tests.
  - Addresses are normalised with `trim().toLowerCase()` inside.

- [x] **Step 1: Write the failing tests.**

`email.test.ts` (no database), with `fetch` stubbed by `vi.stubGlobal`:
- **Resend path:** the URL is `https://api.resend.com/emails` and the header is `Authorization: Bearer re_test`. The body's `to` is `["you@example.com"]`. With `EMAIL_FROM` unset, `from` is `"DevLens <noreply@devlenshq.dev>"`. The result is `"sent"`.
- **Failure:** `fetch` resolving with status 500 gives `"failed"`. `fetch` rejecting gives `"failed"`, with no throw.
- **Outbox:** with no key and `EMAIL_OUTBOX_DIR` set to a temporary folder, exactly one JSON file is written, containing `to` and the link. The result is `"outbox"`.
- **Neither:** the result is `"not-configured"`, and the `console.warn` call doesn't contain the address.
- **`appUrl`:** `appUrl("/reset-password?token=x", { APP_URL: "https://devlenshq.dev" })` gives `"https://devlenshq.dev/reset-password?token=x"`.
- **Emails:** `resetEmail` text contains the link and "one hour". `verificationEmail` HTML contains the link.

`email-guard.test.ts`:
- An address is allowed 3 times, then blocked within 15 minutes, and allowed again after the window.
- `" You@Example.COM "` and `"you@example.com"` share the limit.
- 20 different addresses from one IP are allowed, and the 21st is blocked.

- [x] **Step 2: Run them and watch them fail.** Run `npx pnpm --filter dashboard exec vitest run test/email.test.ts test/email-guard.test.ts`. Expected: FAIL (modules not found).
- [x] **Step 3: Implement both modules.**
- [x] **Step 4: Run the tests.** Expected: PASS.
- [x] **Step 5: Commit:** `feat(email): Resend sender with dev outbox, links from APP_URL, send limits`.

---

### Task 3: Account flows, sign-up and GitHub joining

**Files:**
- Create: `apps/dashboard/lib/account-email.ts`, `apps/dashboard/lib/password.ts`
- Modify:
  - `apps/dashboard/app/(auth)/actions.ts`: `SignUpSchema` uses `PasswordSchema`, and `signUp` calls `sendVerification` after the user is created.
  - `apps/dashboard/lib/github-login.ts`: `findOrCreateGitHubUser`.
- Test: `apps/dashboard/test/account-email.test.ts`, plus additions to the existing GitHub-login test (`grep -l findOrCreateGitHubUser test/`).

**Interfaces:**
- Consumes: Task 1 (`issueToken`, `peekToken`, `consumeToken`), Task 2 (`sendEmail`, `appUrl`, `verificationEmail`, `resetEmail`, `emailAllowed`), and `revokeSessions` from `lib/session-version.ts`.
- Produces:
  - `lib/password.ts`: `PasswordSchema` (zod: min 10 with "Password must be at least 10 characters", at most 72 UTF-8 bytes with "Password must be at most 72 characters"). Moved out of the actions file unchanged.
  - `FORGOT_PASSWORD_ANSWER = "If an account uses that address, we've sent a link. It works for one hour."` (in `lib/account-email.ts`).
  - `sendVerification(userId: string, ip: string): Promise<"sent" | "limited" | "already-verified">`. It looks up the user, returns `"already-verified"` when `emailVerifiedAt` is set, checks `emailAllowed(user.email, ip)`, then issues a token and sends `verificationEmail(user.email, appUrl("/verify-email?token=" + token))`. Any send result other than `"limited"` counts as `"sent"`.
  - `confirmEmail(token: string): Promise<boolean>`. It consumes a `verify_email` token and sets `emailVerifiedAt = now` on the token's user.
  - `requestPasswordReset(rawEmail: string, ip: string): Promise<void>`. It normalises the address and returns silently when the address is invalid, unknown or over the limit. Otherwise it issues a `reset_password` token and sends `resetEmail` with `appUrl("/reset-password?token=" + token)`.
  - `resetPassword(token: string, password: string): Promise<"done" | "invalid-token" | { error: string }>`:
    - It validates with `PasswordSchema` first, giving `{ error }`.
    - Then it consumes the token, giving `"invalid-token"`.
    - Then, in one transaction, it sets `passwordHash = bcrypt(password, 12)` and `emailVerifiedAt = now`, increments `sessionVersion`, and deletes the user's other `reset_password` tokens.
  - `findOrCreateGitHubUser(email)` (same signature):
    - A new user gets `emailVerifiedAt = now`.
    - A verified existing user joins unchanged.
    - An existing user with `emailVerifiedAt == null`: in one update, set `emailVerifiedAt = now`, set `passwordHash = null` and increment `sessionVersion`, then return the updated `sessionVersion`.

- [x] **Step 1: Write the failing tests** in `test/account-email.test.ts`.

Setup: `EMAIL_OUTBOX_DIR` points at a fresh temporary folder per test, and `APP_URL=https://devlenshq.dev`. Add a helper `lastLink()` that reads the newest outbox file and pulls out the `https://devlenshq.dev/...token=...` URL. Call `resetEmailGuard()` in `beforeEach`.

- **sendVerification:** it sends a link to the user's address that starts with `https://devlenshq.dev/verify-email?token=`. `confirmEmail` with that token gives `true`, and the user's `emailVerifiedAt` is not null. Reusing the token gives `false`.
- **Already verified:** `sendVerification` for a verified user gives `"already-verified"` and writes no outbox file.
- **Wrong session (Review Focus 4):** `confirmEmail` confirms the token's user. A second user stays unverified.
- **Same answer (Review Focus 2):**
  - `requestPasswordReset("  A@B.CO ", ip)` writes one outbox file addressed to `a@b.co`.
  - An unknown address writes nothing and resolves the same way.
  - The fourth request within 15 minutes writes nothing.
- **resetPassword:**
  - With the link's token and `"a-new-password"`, it gives `"done"`.
  - `bcrypt.compare("a-new-password", hash)` is true, `emailVerifiedAt` is set, and `sessionVersion` went up by 1.
  - Reusing the token gives `"invalid-token"`.
  - `"short"` gives `{ error: "Password must be at least 10 characters" }` and leaves the token unused (a later valid submit still gives `"done"`).
- **Expired at submit (Review Focus 3):** with `vi.useFakeTimers()`, issue the token, move forward 61 minutes, and `resetPassword` gives `"invalid-token"`.
- **Links ignore Host (Review Focus 5):** the outbox link starts with `APP_URL` even with `process.env.AUTH_URL = "https://evil.example"` set alongside `APP_URL`. Nothing in these flows reads request headers; the test pins it.
- **signUp:** `signUp(form({ email: "new@b.co", password: "long-enough-pw" }))` writes one verification email.
- **GitHub, in the existing GitHub-login test file:**
  - joining an unverified user that has a password gives `passwordHash === null`, `emailVerifiedAt` set, and `sessionVersion` + 1;
  - joining a verified user leaves `passwordHash` unchanged;
  - creating a new user gives `emailVerifiedAt` set.

- [x] **Step 2: Run them and watch them fail.** Run `npx pnpm --filter dashboard exec vitest run test/account-email.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** `lib/password.ts`, then `lib/account-email.ts`, then the `signUp` and `findOrCreateGitHubUser` changes. `signUp` reads the IP with `clientIp(await headers())`. A send problem never changes `signUp`'s result.
- [x] **Step 4: Run these tests and the existing auth tests.** Run `npx pnpm --filter dashboard exec vitest run test/account-email.test.ts test/auth-flow.test.ts test/auth.test.ts` plus the GitHub-login test file. Expected: PASS.
- [x] **Step 5: Commit:** `feat(auth): email verification, password reset, and GitHub joins only proven addresses`.

---

### Task 4: Pages, actions and the banner

**Files:**
- Create:
  - `apps/dashboard/app/(auth)/forgot-password/page.tsx`
  - `apps/dashboard/app/(auth)/reset-password/page.tsx` and `reset-form.tsx` (client)
  - `apps/dashboard/app/(auth)/verify-email/page.tsx`
  - `apps/dashboard/components/verify-email-banner.tsx`
- Modify:
  - `apps/dashboard/app/(auth)/actions.ts`: add `forgotPasswordAction`, `resetPasswordAction` and `resendVerificationAction`.
  - `apps/dashboard/app/(auth)/login/page.tsx`: add the "Forgot password?" link, and a notice when `?reset=1`.
  - `apps/dashboard/app/projects/page.tsx`, `app/projects/[projectId]/page.tsx` and `app/account/page.tsx`: show the banner.

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `forgotPasswordAction(prev: { sent?: boolean }, formData): Promise<{ sent: true }>`. It always gives `{ sent: true }`, and the page then shows `FORGOT_PASSWORD_ANSWER`.
  - `resetPasswordAction(token: string, prev: { error?: string }, formData): Promise<{ error?: string }>`:
    - On `"done"`, it calls `redirect("/login?reset=1")`.
    - On `"invalid-token"`, it gives `{ error: "This link has expired or was already used. Ask for a new one." }` with a link to `/forgot-password`.
    - On `{ error }`, it gives `{ error }`.
  - `resendVerificationAction(): Promise<{ note: string }>`. It requires a session, then:
    - `"sent"` gives "Sent. Check your inbox.";
    - `"limited"` gives "Wait a few minutes before sending another.";
    - `"already-verified"` gives "Your email is already confirmed."
  - The `VerifyEmailBanner({ email })` server component renders nothing for verified users. Otherwise it renders "Confirm your email: we sent a link to {email}." with a Resend form, and the result in a `role="status"` line. It's a client child using `useActionState`.

Page behaviour:
- `/verify-email?token=` calls `confirmEmail` on the server when the page renders. Success shows "Email confirmed" and a link to `/projects`. Failure shows "This link has expired or was already used." and, when logged in, the Resend form. It doesn't require login.
- `/reset-password?token=` calls `peekToken` to decide between the form and the expired message. It never consumes the token on GET.
- The login page with `?reset=1` shows "Password changed. Log in with your new password." in a `role="status"` line.
- Pages follow the existing `(auth)` layout and `AuthForm` look: labels, error text, 44 px targets on phones.

- [x] **Step 1: Write the failing e2e tests** in `e2e/email.spec.ts`. Read links from the newest file in `e2e/.email-outbox/` (`readdirSync`, sorted, then `JSON.parse`), waiting with `expect.poll` until it appears.
  - **"sign up, confirm the email from the link, and the banner goes":**
    - Sign up with a fresh `email-${Date.now()}@devlens.test`.
    - The `/projects` page shows the text "Confirm your email".
    - Opening the link shows the heading "Email confirmed".
    - On `/projects`, "Confirm your email" is no longer shown.
  - **"forgot password: the link sets a new password and ends old sessions":**
    - Sign up in context A. In context B, request a reset for that address on `/forgot-password`.
    - The page shows `FORGOT_PASSWORD_ANSWER`.
    - Open the outbox link and set `"a-brand-new-pw"`. The URL ends in `/login?reset=1`, and "Password changed" is visible.
    - Context A reloading `/projects` ends up at `/login`.
    - Logging in with the new password reaches `/projects`.
  - **"a used reset link says so":** open the same link again, and "This link has expired or was already used" is shown.
  - **"forgot password answers the same for an unknown address":** the answer is identical, and no new outbox file appears.
- [x] **Step 2: Wire the e2e environment.**
  - In `playwright.config.ts`, the dashboard `webServer.env` gets `EMAIL_OUTBOX_DIR: path.resolve("e2e/.email-outbox")` and `APP_URL: state.dashboard`.
  - `e2e/global-setup.ts` empties that folder.
  - Add `e2e/.email-outbox/` to `.gitignore`.
- [x] **Step 3: Run the tests and watch them fail.** Run the scratchpad e2e script with `e2e/email.spec.ts`. Expected: FAIL (no "Forgot password?" or banner).
- [x] **Step 4: Implement** the pages, actions, banner and login link.
- [x] **Step 5: Run the tests.** Run `e2e/email.spec.ts`, then the auth, settings and responsive specs, since the 320 px check must include the new pages: add `/forgot-password` and `/reset-password?token=x` to the page list in `e2e/responsive.spec.ts`. Expected: PASS.
- [x] **Step 6: Commit:** `feat(auth): forgot-password, reset and confirm-email pages; confirm banner`.

---

### Task 5: Documentation and full verification

**Files:**
- Modify:
  - `apps/dashboard/README.md`: an "Email: verification and password reset" section with *How it works*, *Key files*, *Viva questions*, and the environment variables `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` and `EMAIL_OUTBOX_DIR`.
  - `docs/architecture.md`: the auth section, data model (`EmailToken`, `emailVerifiedAt`) and security model (hashed tokens, `APP_URL` against link poisoning, GitHub joining rule, Resend as a processor).
  - `apps/dashboard/app/docs/security/page.tsx`: what Resend receives (address and message), tokens hashed, single use, and expiry.
  - `apps/dashboard/app/docs/troubleshooting/page.tsx`: "I didn't get the email" (check spam; links expire in 1 h or 24 h; ask for a new one; limit of 3 per 15 minutes).

Viva questions to answer in the README:
- Why hash the tokens?
- Why does opening the reset page not use the token?
- Why build links from `APP_URL`?
- What stops someone from signing up with your address first?
- Why does a reset log out every session?

- [x] **Step 1: Write the documentation above.**
- [x] **Step 2: Run the full verification.**
  - `npx pnpm --filter dashboard typecheck`
  - `npx pnpm --filter dashboard lint`
  - `npx pnpm --filter dashboard test`
  - the full e2e suite

  Expected: all pass. A "Can't reach database server" failure is the network: rerun that file.
- [x] **Step 3: Commit:** `docs(auth): email verification and password reset`.
- [x] **Step 4: Report** the files changed, the verification results, and the remaining manual steps:
  - add the Resend DNS records for `devlenshq.dev`;
  - create the API key;
  - set `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL` when deploying;
  - add the variables to `.env.example` once the teammate's change lands.

# DevLens dashboard

The Next.js app where developers sign in, create projects, receive spans from the SDKs, and explore traces. Each plan task adds its own section below.

## Running it locally

1. Start Postgres with `docker compose up -d` from the repo root, or use a local Postgres with databases `devlens`, `devlens_test` and `demo`.
2. Copy the dashboard block of `/.env.example` to `apps/dashboard/.env` and fill it in. Also set `TEST_DATABASE_URL` to the `devlens_test` database.
3. `pnpm --filter dashboard db:migrate`, then optionally `pnpm --filter dashboard db:seed` (creates `demo@devlens.test` with `SEED_PASSWORD`).
4. `pnpm --filter dashboard dev` and open http://localhost:3000.

Tests: `pnpm --filter dashboard test`. They migrate and wipe the `*_test` database and refuse to run against any other.

## Auth (Task 2)

### How it works

1. **Sign up** (`/signup`): `signUp` validates the form with zod (valid email; password 10–72 bytes, because bcrypt ignores anything past 72 bytes), lowercases the email, and stores a bcrypt hash at cost 12. A duplicate email is caught from the database's unique constraint (Prisma error `P2002`), so two simultaneous sign-ups can't both succeed. The signup form then logs the new user straight in.
2. **Log in** (`/login`): Auth.js's Credentials provider looks up the user and compares the password with bcrypt. Wrong email and wrong password give the same message and take the same time (unknown emails are compared against a dummy hash), so the form can't be used to discover who has an account.
3. **Session**: Auth.js stores the session in a signed, http-only JWT cookie, with no session table. The user id is the JWT `sub`, exposed as `session.user.id`.
   - **Lifetime:** 7 days, refreshed daily while in use.
   - **Revocation:** a signed cookie can't be deleted from the server, so each one carries the user's `sessionVersion`, and the `jwt` callback checks it on every request (`sessionIsCurrent`). Within one page render that check is cached (React's `cache`), so the page, the header and `requireUserId` share one database query. The proxy runs before rendering, outside that cache, so a protected page costs about two small queries. **Log out everywhere** (`/account`) bumps the version (`revokeSessions`), which ends every session on every device. A deleted user's cookies die the same way.
4. **Protecting pages**: `proxy.ts` (Next.js 16's new name for `middleware.ts`) redirects signed-out visitors of `/projects/*` and `/account` to `/login`. That's only a quick first check. The real check is `requireUserId()`, which every protected page, server action and route handler must call itself.
5. **Brute-force limits** (`lib/login-guard.ts`): failed logins are counted in a 15-minute window, at three levels:
   - **email + network: 5.** Stops one attacker guessing one account, without letting them lock the real owner out: a limit per email alone would refuse even the owner's correct password after anyone's 5 failures.
   - **network: 30.** Stops one connection spraying guesses across many accounts.
   - **email: 50**, from all networks together. Stops a guessing campaign against one account. Reaching it locks the owner out too, so a **password reset clears every count for that email** (`clearLoginFailuresFor`): whoever controls the inbox can always get back in.

   Past a limit, the login form says "Too many attempts…", and even the right password waits. Only failures count, so a user who types it right is never slowed. The check runs in `verifyCredentials` (called by Auth.js's `authorize`, so a raw POST to `/api/auth/callback/credentials` is limited too) and again in the login action, so the form can say why.

   **Sign-ups** are limited to 30 per network per window (`signUpAllowed`), counting only attempts that pass the form's checks. Each costs a bcrypt hash, and "Email already registered" would otherwise be a free way to test which emails have accounts. 30 leaves room for a class signing up on one campus network.

   **Which network:** `clientIp` takes the address from `X-Real-IP`, which Railway's edge sets, replacing anything the client sent. `X-Forwarded-For` is only a fallback for local development, because a client can write its own first entry. Two headers are never read: `CF-Connecting-IP` (Railway passes a client's own copy through unchanged, and no real Cloudflare proxy sits in front, since the DNS records are DNS only) and `True-Client-IP` (only Cloudflare Enterprise sets it, so elsewhere anyone can). An IPv6 address counts as its /64 network (`networkKey`), because one home or phone connection usually controls billions of addresses and could otherwise switch to a fresh budget each time. The deployment checklist verifies the header after the first deploy.

   All of this is in memory, on one instance, like the ingest limiter: a restart resets the counts. Old counts are swept once there are more than 10,000.
6. **GitHub login** (`lib/github-login.ts`), shown only when `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` are set.
   - The `signIn` callback asks GitHub for the user's emails and accepts only the **verified primary** one: an unverified address could belong to someone else and would hand them that account.
   - The `jwt` callback links it to the DevLens account with that email, or creates one without a password (`passwordHash` is null, so password login never works for it). An existing account whose email was never confirmed loses its password and its sessions first (see *Email* below).
   - Errors from the GitHub round trip come back to `/login?error=…` and are shown in words.

### Key files

| Path | Role |
|---|---|
| `prisma/schema.prisma` | `User`, `Project`, `Span` models |
| `prisma.config.ts` | Prisma CLI config; migrations use `DIRECT_URL` |
| `prisma/migrations/` | SQL migrations, applied with `prisma migrate deploy` |
| `prisma/seed.ts` | Creates `demo@devlens.test` |
| `lib/db.ts` | The shared Prisma client (Prisma 7 `pg` adapter, `DATABASE_URL`) |
| `auth.ts` | Auth.js config: Credentials provider, JWT sessions, callbacks |
| `lib/session.ts` | `requireUserId()`: the real auth check |
| `proxy.ts` | Early redirect to `/login` for `/projects/*` |
| `app/(auth)/actions.ts` | `signUp`, `logIn`, `signUpAndLogIn` server actions |
| `app/(auth)/auth-form.tsx` | The shared email + password form |
| `app/api/auth/[...nextauth]/route.ts` | Auth.js HTTP endpoints |
| `test/setup.ts`, `test/global-setup.ts`, `test/test-db-url.ts` | Test database safety check, migrations, `resetDb()` |

### Viva questions

- **Why bcrypt and not SHA-256 for passwords?** bcrypt is deliberately slow (cost 12 is about 4,000 rounds of its key setup) and salted, so leaked hashes are expensive to brute-force. SHA-256 is fast, which helps attackers. (Project *secret keys* use SHA-256 in Task 3, because they are long random strings, not human-chosen passwords.)
- **Why is there a 72-character limit?** bcrypt only uses the first 72 bytes. Without the limit, two different long passwords sharing the first 72 bytes would both work.
- **Why catch P2002 instead of checking "does this email exist?" first?** Check-then-insert has a race: two requests can both see "no user" and both insert. The database's unique index is the only reliable check.
- **Why is `proxy.ts` not enough to protect pages?** It is an optimistic redirect that only runs for matched paths. A missed path or matcher typo would expose data, so each page and action re-checks with `requireUserId()`.
- **Where is the session stored?** In a signed JWT cookie (`AUTH_SECRET` signs it). The server can verify it without a database lookup; the trade-off is that a session can't be revoked before it expires.

## Email: verification and password reset

### How it works

1. **Sending** (`lib/email.ts`): one `fetch` to Resend's API when `RESEND_API_KEY` is set, given up after 5 seconds (`EMAIL_TIMEOUT_MS`), because sign-up waits on it. In production, a key without `APP_URL` sends nothing, rather than links to localhost. Without it, with `EMAIL_OUTBOX_DIR` (local dev and e2e), each email is written there as JSON instead. With neither, one warning is logged and nothing is sent. `sendEmail` never throws and never logs an address or a link, so email trouble can't break sign-up or login.
2. **Links** (`appUrl`) are built from `APP_URL`, never from the request's `Host` header. Otherwise anyone could request a reset for your address with `Host: evil.example`, and you'd get a genuine DevLens email whose link leads to their site.
3. **Tokens** (`lib/email-tokens.ts`): 32 random bytes per link. Only their SHA-256 is stored in `EmailToken`, so a database leak doesn't give working links.
   - **Expiry:** confirm links last 24 hours, reset links 1 hour.
   - **Single use:** `consumeToken` deletes the row and only the request that actually deleted it wins, so a double-click can't use a link twice.
   - **Latest only:** a new link deletes older ones of the same kind.
4. **Confirm your email** (`lib/account-email.ts`): sign-up sends a link to `/verify-email?token=…`. Opening it only checks the link; the **Confirm my email** button (a POST, `confirmEmailAction`) sets `User.emailVerifiedAt`. Mail scanners open links on their own: if opening confirmed, a scanner at your company could confirm an account a stranger had signed up with your address. Verification is *soft*: nothing is blocked, and a banner (`VerifyEmailBanner`) on Projects and Account offers **Resend**.
5. **Forgot password**:
   - `/forgot-password` answers the same thing for every address (`FORGOT_PASSWORD_ANSWER`), so it never reveals who has an account.
   - Opening `/reset-password?token=…` only checks the link (`peekToken`); submitting uses it (`resetPassword`). Mail scanners that open links can't burn it, and the hour is checked again on submit.
   - A reset sets the bcrypt hash and confirms the email (the link reached its owner). It bumps `sessionVersion`, which logs out every session, and deletes other reset links.
6. **GitHub and unconfirmed accounts** (`findOrCreateGitHubUser`): someone could sign up with your address before you, with their own password. When you then log in with GitHub (which proves the address is yours), that account's password is removed and its sessions end. A confirmed account is joined as it is. A new GitHub account starts confirmed.
7. **After the response** (`lib/after-response.ts`): sign-up and Forgot password send their email with Next's `after()`, just after the page has answered. So sign-up never waits on Resend, and Forgot password takes the same time for every address, which means its speed can't reveal who has an account. (Resend on the banner still waits, so it can say "Sent" or "Wait a few minutes".)
8. **Limits** (`lib/email-guard.ts`): 3 emails per address and 20 per IP every 15 minutes, in memory. Past the limit, Forgot password still gives its usual answer, and Resend says to wait.

**Settings:**
- `RESEND_API_KEY`
- `EMAIL_FROM` (default `DevLens <noreply@devlenshq.dev>`)
- `APP_URL` (e.g. `https://devlenshq.dev`; falls back to `AUTH_URL`, then `http://localhost:3000`)
- `EMAIL_OUTBOX_DIR` (dev and e2e only; `.email-outbox/` is git-ignored)

Until the `devlenshq.dev` DNS records are verified in Resend, Resend only delivers to the Resend account owner's address. For the production values (and everything else a deploy needs), see the deployment checklist in `docs/architecture.md`, section 6b.

### Key files

| Path | Role |
|---|---|
| `lib/email.ts` | `sendEmail`, `appUrl`, the two emails |
| `lib/email-tokens.ts` | `issueToken`, `peekToken`, `consumeToken`, `hashToken` |
| `lib/account-email.ts` | `sendVerification`, `confirmEmail`, `requestPasswordReset`, `resetPassword` |
| `lib/email-guard.ts` | Send limits |
| `lib/after-response.ts` | `afterResponse`: send after the response (`after()`), or straight away outside a request |
| `lib/password.ts` | `PasswordSchema`, shared by sign-up and reset |
| `app/(auth)/forgot-password/`, `reset-password/`, `verify-email/` | The three pages |
| `components/verify-email-banner.tsx`, `components/resend-verification.tsx` | The banner and its Resend button |
| `test/email*.test.ts`, `test/account-email.test.ts`, `e2e/email.spec.ts` | Tests; the e2e reads links from `e2e/.email-outbox/` |

### Viva questions

- **Why hash the link tokens?** A link is a key to the account. Stored as SHA-256, a leaked database gives no working links, just like the project secret keys.
- **Why does confirming need a button click?** The same scanners would otherwise confirm accounts nobody checked. A confirmed account is joined by GitHub login as it is, so a stranger's password would survive.
- **Why doesn't opening the reset page use the link?** Mail scanners and link previews open links on their own. If opening used it, the real user would find it dead. Only the form submit uses it.
- **Why build links from `APP_URL`?** The `Host` header is chosen by whoever sends the request. Built from it, a reset email could carry a genuine-looking link to an attacker's site.
- **What stops someone from signing up with your address first?** Their account stays unconfirmed. When you log in with GitHub, or reset the password through your inbox, you prove the address is yours: their password stops working and their sessions end.
- **Why does a reset log out every session?** Someone who knew the old password may be logged in right now. Bumping `sessionVersion` ends their session too.

## Projects & keys (Task 3)

### How it works

1. **Creating a project** (`/projects`): the form sends a name, allowed origins (one per line) and an optional GitHub repo URL to `createProjectAction`. The action re-checks the session with `requireUserId()` and calls `createProject`.
2. **Validation in `createProject`**: the name is trimmed (1–100 characters). Each origin goes through `new URL(o).origin`, so `http://localhost:3001/app?x=1` becomes `http://localhost:3001`. Only `http:` and `https:` are allowed, duplicates are removed, and there are at most 20. The repo URL must be exactly `https://github.com/owner/repo`. Any problem throws `ProjectInputError`, which the action turns into a form error. Any other error is a real bug and is rethrown.
3. **Two keys**: `pk_` + 24 random hex characters is the **public key**. It's stored as-is, because it goes into browser code. `sk_` + 32 random hex characters is the **secret key**. Only its SHA-256 hash is stored, and the key itself is returned exactly once, in the action's response, so the form can show it with a "copy it now" warning.
4. **Ownership**: `getOwnedProject(userId, projectId)` looks a project up by id *and* owner. Every page, action and route that takes a project id must use it. Someone else's project gives the same 404 as a project that doesn't exist.
5. **Settings** (`/projects/[projectId]/settings`): shows the public key with a copy button, the allowed origins, the repo link, and the environment variables to paste into the instrumented app. It never shows the secret key or its hash.

### Key files

| Path | Role |
|---|---|
| `lib/projects.ts` | `createProject`, `getOwnedProject`, `listProjects`, `hashKey`, `ProjectInputError` |
| `app/projects/actions.ts` | `createProjectAction`: session check, input to `createProject`, errors to form state |
| `app/projects/page.tsx` | Project list and the create form |
| `app/projects/create-project-form.tsx` | Client form; shows the new keys once |
| `app/projects/[projectId]/settings/page.tsx` | Keys, origins, repo link, setup snippet |
| `components/setup-snippets.tsx` | `envSnippet` (shared with settings), SDK setup snippets, and `FirstTraceChecklist`: what a new project with no traces shows instead of an empty list |
| `test/setup-snippets.test.ts` | Snippets name only the public key, use matching env names, guard `configure`, and install from npm |
| `components/copy-button.tsx` | `CopyButton` and `KeyField` (monospace value + copy) |
| `test/projects.test.ts` | Key format and hashing, ownership, origin and repo validation |

### Viva questions

- **Why SHA-256 for the secret key when passwords use bcrypt?** The key is 128 random bits, so there is nothing to guess and a slow hash adds no protection; SHA-256 lets ingest find the project with one indexed lookup (`secretKeyHash`). Passwords are short and human-chosen, so they need bcrypt's deliberate slowness.
- **Why can't the dashboard show the secret key again?** Only the hash is stored, and a hash can't be reversed. If the database leaks, the attacker gets hashes, not working keys.
- **Why is the public key safe in browser code?** It can only submit `browser` spans, and only from the project's allowed origins (enforced in ingest, Task 4). It can't read anything. A non-browser client can fake the `Origin` header, so this limits honest browsers; it isn't authentication.
- **Why must the repo URL match `https://github.com/owner/repo` exactly?** It is rendered as a link. A looser check could store `javascript:alert(1)`, which would run code when clicked (stored XSS).
- **What does a brand-new project show?** Instead of an empty table, a three-step "Get your first trace" checklist: the env snippet (public key filled in, secret key only as a placeholder, because it is never shown twice), SDK setup, and "use your app". The trace list page already refreshes itself (`LiveRefresh`), so the first trace replaces the checklist within a few seconds, with no extra code.
- **How do outside apps get the SDKs?** From npm: `npm install @devlenshq/sdk-browser @devlenshq/sdk-node`. Inside this repo the packages point at their TypeScript source, so the demo app and tests need no build; publishing builds them to JavaScript (see docs/architecture.md "Publishing the SDKs").
- **Why does someone else's project return 404 instead of 403?** A 403 would confirm that the id exists. A 404 reveals nothing.
- **Why normalize origins with `new URL(o).origin`?** Browsers send the `Origin` header as scheme + host + port only, lowercase, with no path or trailing slash. Storing the same form makes ingest's check an exact string match.

## Ingest (Task 4)

### How it works

`POST /api/ingest` is the only way spans get into DevLens. Both SDKs send `{ "key": "...", "spans": [...] }` as JSON with `Content-Type: text/plain`. That content type keeps the browser request a CORS "simple request", so there is no preflight `OPTIONS` round trip. `handleIngest` runs the checks cheapest first, so bad requests are rejected before they cost a database query:

1. **Size**: the body is read in chunks and abandoned as soon as it passes 1 MiB → `413`. It does not trust `Content-Length`, which a client can omit or fake.
2. **JSON + schema**: `IngestBatchSchema` from `@devlenshq/shared` is strict: 1–500 spans, size limits, and no unknown fields. A forged `ingestSource` field is rejected → `400`.
3. **Key**: `pk_…` is looked up as-is, `sk_…` by its SHA-256 hash → `401` if neither matches.
4. **Public key rules**: the `Origin` header must be one of the project's allowed origins (a missing or `"null"` Origin never matches), and every span must be `kind: "browser"` → `403`.
5. **Rate limit**: at most 600 spans per project per minute. Duplicates count, and a rejected batch doesn't → `429`.
6. **Store**: each span is sanitized, labelled with `ingestSource` (`browser-public` or `server-secret`, decided by which key was verified), and inserted with `createMany({ skipDuplicates: true })`. A span id already stored for the project is skipped, so the first copy wins and can't be overwritten. Re-sent batches are harmless. → `202 { accepted }`, the number of newly stored spans.

When the Origin was accepted, every response from step 4 on carries `Access-Control-Allow-Origin: <that origin>` and `Vary: Origin`, never `*`, so the browser SDK can read the status. Other origins get no CORS header, so the browser blocks the page from reading the response.

### Key files

| Path | Role |
|---|---|
| `lib/ingest.ts` | `handleIngest`: the checks above, CORS, row mapping |
| `lib/rate-limit.ts` | `allowSpans`: per-project fixed 60 s window, in memory |
| `app/api/ingest/route.ts` | The route; just calls `handleIngest` (Node runtime) |
| `test/ingest.test.ts` | Keys, origins, kinds, size, schema, flood, idempotency, CORS |
| `test/rate-limit.test.ts` | Window reset, rejected batches, idle cleanup (fake clock) |

### Viva questions

- **Why `text/plain` instead of `application/json`?** A cross-origin `application/json` POST triggers a CORS preflight (`OPTIONS`) first: two round trips per batch, and `sendBeacon` can't do it at all. `text/plain` is a "simple request" with no preflight; the server parses the body as JSON anyway.
- **Does the Origin check stop attackers?** No. Any non-browser client (curl, a script) can send any `Origin` header. It stops *other websites' pages* from using your public key through visitors' browsers. That's why the public key can only add browser spans, and why stored spans say `browser-public`: treat them as claims, not proof.
- **Why is `ingestSource` set by the server, and why reject it in the body?** If clients could label their own spans, a browser could pass its spans off as `server-secret` (trusted server evidence). Only the key the server verified decides the label.
- **Why read the body in chunks instead of checking `Content-Length`?** The header is optional and can lie. Reading everything first would let one request use unlimited memory; stopping at 1 MiB bounds it.
- **What happens if the same batch is sent twice?** The SDKs retry once on network errors, so it does happen. The primary key `(projectId, id)` plus `skipDuplicates` stores each span once, and the first copy wins.
- **What are the rate limiter's limits?** It's in memory, so it only works with one server instance and resets on restart. 600/minute is a demo default, not a measured capacity. The upgrade path is a shared counter in Postgres or Redis.

## OpenTelemetry ingest (any backend language)

### How it works

1. **One more endpoint, same pipeline.** `POST /api/otlp/v1/traces` (`lib/otlp/ingest.ts`) accepts OpenTelemetry's standard OTLP/HTTP format, so a Python, Go, Java, .NET, Ruby or PHP backend sends its normal OpenTelemetry traces to DevLens. After decoding and mapping it reuses `/api/ingest`'s pieces: `readBodyBytes` (1 MiB cap), `findProjectByKey`, `allowSpans` (the same 600/min budget), `sanitizeSpan` and `toRow`.
2. **Two formats, one shape.** `decode.ts` reads JSON (`JSON.parse`, with nanosecond times quoted first so they don't lose precision) and protobuf (`protobufjs` with the official `opentelemetry-proto` v1.5.0 descriptor, vendored as `otlp-proto.json` by `scripts/generate-otlp-proto.mjs`). Both produce `OtlpTracesRequest` (`types.ts`): hex ids (base64 and bytes converted), string times, flat attributes.
3. **Allowlist mapping.** `mapOtlpRequest` (`map.ts`) builds each DevLens span from a few attributes, reading the old and new semantic-convention names:
   - kind: database if `db.system(.name)`, http if an HTTP method, otherwise function; never browser;
   - method, path (no query), status, table and operation;
   - an error message from the exception event (first line, SQL values hidden);
   - a source from `code.file.path` or the stack trace.

   Everything else is dropped, and each result must pass `SpanSchema`.
4. **Where it broke, in any language.** `sourceFromStacktrace` (`stack.ts`) reads Python, Java, .NET, Go, Node, Ruby and PHP stack formats. It skips library frames (by path, or by namespace for Java and .NET) and makes the path relative with the `devlens.repo_root` resource attribute. If no frame qualifies, it leaves the source out.
5. **Hostile or odd input stays cheap and contained.**
   - Stack traces are read only up to 64 KiB, 500 lines and 1,000 characters per line, so a 1 MiB trace can't stall the server in a regex.
   - Out-of-range times, durations and line numbers reject one span, not the batch.
   - gzip bodies are accepted, and limited to 1 MiB after decompression.
   - A batch over 600 spans gets 413, because it could never fit the per-minute budget.
6. **Answers OTel exporters understand.** It replies 200 with an `ExportTraceServiceResponse` in the request's own format, with `partialSuccess.rejectedSpans` for spans it couldn't map, and 429 with `Retry-After: 60`.

7. **"Connect a backend" picker** (`components/connect-backend.tsx`, data in `lib/connect-backends.ts`). You choose your stack (Next.js, Python, Java/Kotlin, .NET, Node.js, PHP, Go, Ruby) and get the exact install line, environment variables and run command.
   - The dashboard's address and the project's keys are filled in.
   - Right after a project is created, the secret key is filled in too: the one moment it is known.
   - Most languages use OpenTelemetry's zero-code tools (`opentelemetry-instrument`, the Java agent, .NET auto-instrumentation, Node's `register`, PHP's extension), so no prior OpenTelemetry setup and no code changes are needed. Go and Ruby need a few lines.
   - The variables are `export` lines, because the zero-code tools start from a shell.
   - It appears in four places: the new-project panel, Keys & settings, the first-trace checklist and `/docs/other-languages`. The snippets live in one place, so they can't drift.
8. **"Works with your stack"** on the landing page lists the frontends, backend languages and databases DevLens supports, with their logos (`components/stack-logos.tsx`: Simple Icons, CC0, copied in as path data, drawn in `currentColor`).

### Key files

| Path | Role |
|---|---|
| `lib/connect-backends.ts`, `components/connect-backend.tsx` | The backend picker: per-stack install/env/run steps, and its UI |
| `components/stack-logos.tsx` | Logos of supported stacks (Simple Icons, CC0) |
| `lib/otlp/ingest.ts`, `app/api/otlp/v1/traces/route.ts` | The endpoint: checks, decode, map, rate limit, insert, OTLP response |
| `lib/otlp/decode.ts`, `lib/otlp/otlp-proto.json`, `lib/otlp/types.ts` | JSON and protobuf decoding into one normalized shape |
| `lib/otlp/map.ts`, `lib/otlp/stack.ts` | The allowlist mapping, and source locations from stack traces |
| `test/otlp-*.test.ts` | Stack formats, mapping, decoding and endpoint tests |
| `test/fixtures/otlp/` | Real recordings from Python, Node and Java OpenTelemetry apps, and what they taught us |
| `e2e/otlp.spec.ts`, `e2e/fixtures/python-otel/` | Browser SDK + a Python backend in one trace (opt-in: `DEVLENS_E2E_PYTHON=1`) |

### Viva questions

- **Why OpenTelemetry instead of writing an SDK per language?** It's the industry standard: official SDKs for every major language, which already record the common frameworks and database drivers, and it uses the same W3C `traceparent` header as our browser SDK. One endpoint gives us every language, and teams keep the setup they already have.
- **Why accept protobuf as well as JSON?** Most OTel SDKs (Python's and Go's among them) only send protobuf over HTTP. JSON-only would have needed a relay service in front of DevLens, which nobody would run just to try it.
- **Doesn't OpenTelemetry record too much?** Yes. It records SQL text, full URLs and more, so the mapping copies an allowlist and drops everything else. Recording real apps showed that even error messages carry values: SQLAlchemy appends the parameters, and H2 and MySQL quote them in the first line. Messages are cut to their first line and SQL values are hidden, and each case has a test.
- **Why only the secret key?** OTLP comes from servers. Accepting the public key here would let anyone with it send non-browser spans, which `/api/ingest` forbids.
- **How do browser and Python spans end up in one trace?** The browser SDK adds `traceparent` to its fetch. OpenTelemetry's server instrumentation continues any incoming W3C `traceparent` by default, so the Flask span's parent is the browser's fetch span. `e2e/otlp.spec.ts` checks this with a real browser and a real Python app.

## Trace list (Task 8)

### How it works

1. **There is no Trace table.** A trace is all the spans sharing a `traceId`, so the list is computed from `Span` on every read with one grouped SQL query (`listTraces` in `lib/traces.ts`).
2. **One row per trace.** `GROUP BY "traceId"` gives, per trace: the name of the root span (`rootName`: the span with no parent, usually the user action; the earliest span if every span has a parent), the earliest start time, the duration (last span's end minus first span's start), the span count, and `hasError` (`bool_or(status = 'error')`).
3. **Filters run on the groups.** "Failed only" keeps traces where any span failed; the search keeps traces where any span name contains the text (`ILIKE`, so case doesn't matter). Both are `HAVING` conditions, because they are about the whole trace, not one span.
4. **Newest first, 50 per page.** "Older" passes the last row's start time as `before`, so the next page continues from there. The limit is capped at 100 so a crafted URL can't ask for a huge page.
5. **The page** (`app/projects/[projectId]/page.tsx`) checks the session with `requireUserId()`, then ownership with `getOwnedProject()`: another user's project is a 404, the same as a missing one. Filters and paging live in the URL (links for All / Failed only, a plain GET form for search), so a filtered view can be bookmarked and works without client JavaScript. Rows are a table on wide screens and cards on phones.
6. **"What broke" per failed row.** After the list query, `traceVerdicts` loads the spans of just the failed rows on the page (one more query) and runs `verdictOf` (`lib/verdict.ts`) on each: the root cause's name and its Prisma code or HTTP status, the same answer the trace page header shows. So you can triage without opening every trace. Each whole row is a link (a "stretched" link: the name's `::after` covers the row).
7. **The projects list** shows "N failed in 24 h" per project (`failedTraceCounts`: failed traces, counted once each, grouped by project), so you know which project to open.
8. **By failure** (`?view=grouped`, `listFailureGroups`): the latest 100 failed traces grouped by what broke (root-cause name + code), newest first. Each group shows a count, when it last happened (`formatRelative`, exact UTC in the `title`) and links to its newest trace, so five identical failures read as one bug (`components/failure-groups.tsx`). The projects list shows when each project last received a trace (`lastTraceTimes`).
9. **`getTraceSpans`** loads one trace's spans, oldest first, as the shared `StoredSpan` shape that the graph, timeline and AI export (Tasks 9–10) use. It filters by `projectId` and `traceId` together, so one project can never read another's spans.

### Key files

| Path | Role |
|---|---|
| `lib/traces.ts` | `listTraces` (grouped query, filters, paging), `traceVerdicts` and `failedTraceCounts` (the list's "What broke" and the projects' failure counts), and `getTraceSpans` (row → `StoredSpan`) |
| `components/failure-groups.tsx` | The By failure view's rows |
| `lib/verdict.ts` | `verdictOf`: where a trace broke (name, code, reason, `file:line`), shared by the list and the trace header |
| `app/projects/[projectId]/page.tsx` | The trace list page: filters, table/cards, empty state, "Older"/"Newest" |
| `app/projects/[projectId]/error.tsx` | Error state when loading fails; never shows the error text |
| `test/traces.test.ts` | Summary maths, filters, paging, search escaping, project isolation, `StoredSpan` mapping, verdicts and failure counts |
| `test/verdict.test.ts` | `verdictOf`: code vs HTTP status, no invented badge, nothing for an OK trace |
| `lib/shortcuts.ts` | `shortcutAction` (the explorer's single-key shortcuts) and `timeTicks` (the timeline axis) |
| `test/shortcuts.test.ts` | Shortcut keys, never while typing or with modifiers; tick steps |

### Viva questions

- **Why compute traces with `GROUP BY` instead of storing a Trace table?** Spans arrive in separate batches from the browser and the server, in any order. A stored trace row would have to be updated on every batch and could disagree with its spans; grouping always reflects exactly what is stored.
- **Is the raw SQL safe from injection?** Yes. Prisma's `$queryRaw` tagged template sends every `${value}` as a bound parameter, never as SQL text. The search text's `%`, `_` and `\` are also escaped, so searching for `%` matches a literal percent sign instead of everything.
- **Why `HAVING` and not `WHERE` for "Failed only"?** `WHERE` filters single spans before grouping, so it would drop the OK spans and change the counts. `HAVING` filters whole traces after grouping: keep the trace if any of its spans failed.
- **Which indexes make this fast?** `(projectId, startTime)` serves the newest-first list for one project; `(projectId, traceId)` serves `getTraceSpans`. Both start with `projectId`, because every query is scoped to one project.
- **Why is `rootName` "the span without a parent" and not just "the earliest span"?** A browser action and its first `fetch` usually start in the same millisecond, so ordering by start time alone (ties by id) named some traces after the fetch. A parentless span is the real root. It also stays correct when browser and server clocks disagree. `traceRoot` in `lib/trace-graph.ts` applies the same rule to the explorer title.
- **What does paging by `before` miss?** Two traces that start in the same millisecond on a page boundary could be skipped. Paging by (startTime, traceId) would fix it; for this MVP it's a documented limit.

## Trace graph (Task 9)

### How it works

The database stores a trace as a flat list of spans. Task 9 turns that list into what the explorer shows. Everything is a pure function: spans in, data out, with no database or React involved.

1. **Building the tree** (`spanDepths`): each span's `parentSpanId` points at its parent. The function works out every span's depth: 0 for a root, 1 for its children, and so on. A span becomes a root (depth 0) when it has no parent, when its parent never arrived (for example, the browser batch was lost when the page closed), or when following parents leads round in a loop. Parent links are untrusted claims from SDKs, so a loop must not hang the page. Every walk keeps a "visited" set and stops on a repeat.
2. **Failure path** (`failurePath`): finds the deepest span with `status: "error"`, then walks up its parents to the root. For the duplicate registration that is click → fetch → `POST /api/register` → `RegistrationService.registerUser` → `DemoUser.create`. The deepest error is a good place to start looking, but it isn't proof of the root cause.
3. **Collapsing** (`defaultCollapsed`): traces with more than 50 spans start with every *successful* subtree collapsed. The branch that holds the error always stays open, so a 500-span trace shows about 20 nodes instead of 500.
4. **Graph** (`toFlow`): picks the visible spans (skipping descendants of collapsed spans, or keeping only the failure path when "focus" is on). It then lays them out in **lanes**: each span goes in the Browser, Server (`http` and `function`) or Database row according to its kind (`laneOf`), and in a column, in tree order (parent before children, children by start time). A span in its parent's lane goes one column right; a span in another lane (the request under its fetch, the query under its function) goes straight below its parent, in the same column, and its edge runs vertically (`sourceHandle`/`targetHandle` bottom → top). Within a lane every span still has its own column. So a typical five-step failing path takes three columns and fits a desktop canvas at full size. It returns React Flow `nodes` and `edges`. Each node carries `orphan` (dashed border), `onFailurePath` (red), `hiddenChildren` (the "+N" badge), its `lane`, `column` and reading `order` (the Left/Right arrow keys follow it), and `offsetPct`/`widthPct` for its timing bar (the same numbers as its Timeline row).
4b. **Keyboard** (`neighbour`): given the laid-out nodes, works out where an arrow key moves focus. Left/Right go to the previous/next step in reading order (a column can hold one node per lane); Up/Down go to the nearest node in the next non-empty lane.
5. **Timeline** (`toWaterfall`): the same tree in depth-first order, with each bar placed as a percentage of the whole trace's duration. Bars are at least 0.5% wide, so 0 ms spans can still be seen and clicked.
6. **AI context** (`buildContext`, server only): picks the spans to export. That is the spans the user shift-clicked, if any, otherwise the failure path, otherwise every span. It sanitizes them again, then copies only allowlisted fields into the JSON. It never includes raw attributes or unselected spans, and it never invents a source location.
7. **Source links** (`sourceUrl`): builds `https://github.com/owner/repo/blob/<commit>/<file>#L<line>`, but only when the repo URL, a full 40-character commit SHA and a safe repo-relative path all check out. Only spans sent with the secret key (`server-secret`) can get a link.

### Key files

| Path | Role |
|---|---|
| `lib/trace-graph.ts` | `spanDepths`, `failurePath`, `defaultCollapsed`, `toFlow` (lane layout), `neighbour` (arrow keys), `toWaterfall`. Safe to import in client components |
| `lib/span-labels.ts` | `statusChip`, `edgeLabel`, `prismaCode`, `PRISMA_MEANINGS`: node chips and edge labels, built only from real span fields |
| `lib/context.ts` | `buildContext`, `contextMarkdown`, `CONTEXT_GUIDE`, `sourceUrl`, `InvestigationContext`. Server only |
| `test/fixtures/traces.ts` | Registration, network failure, server-only (orphan), OK, synthetic 500-span and cyclic traces. Owned with Member 1 |
| `test/trace-graph.test.ts` | Failure path, orphans, collapsing, focus, lane layout, arrow-key neighbours, waterfall, cycles |
| `test/span-labels.test.ts` | Chips and edge labels, including spans with missing data |
| `test/context.test.ts` | Export shape, selection, sanitizing, provenance, source-link safety |

### Viva questions

- **What if the browser's spans never arrive?** The server's `http` span points at a parent that isn't in the trace. Instead of dropping it, it's drawn as a root with a dashed "orphan" border, so the server part of the story is still visible.
- **Why can't a malicious parent link freeze the page?** Every walk up or down the tree tracks the ids it has seen and stops on a repeat, and a loop is cut into a root. Each span is processed a fixed number of times, so the work grows linearly with the number of spans.
- **Why is the deepest error the "failure"?** Errors bubble up: the database throws, then the function, then the fetch is flagged. The deepest one is closest to where the problem started. It's where to look first, not proof of the cause.
- **Why is the AI export built on the server and not in the browser?** One builder means one place that enforces authorization, sanitizing and the rule that only `server-secret` spans get source links. A browser copy could drift from it or be modified.
- **Why does a browser span with a source never get a GitHub link?** Anyone holding the public key can send browser spans with any claimed file and line. A link would make a forged claim look like verified evidence.
- **Why lanes and this column rule, instead of a tree layout library?** React Flow draws nodes where you tell it but doesn't arrange them. The lanes show *where* each step ran (browser, server, database). Within a lane each span has its own column, so two nodes can never overlap, by construction, with no layout library. Stacking a lane-crossing step under its parent keeps the graph compact: the first version gave every span its own column, which made a five-step path too wide to read without zooming out (the design critique's top issue). (Earlier versions used dagre for a top-down tree; it was removed with this layout.)
- **Why can an edge have no label?** Labels use only the sanitized attributes (`method`, `path`, `httpStatus`, `model`, `operation`) and the Prisma code at the start of the error message. If those aren't there, a label would be a guess, and a wrong label sends a developer to the wrong place.

## Explorer (Task 10)

### How it works

1. **The page** (`/projects/[projectId]/traces/[traceId]`) runs on the server. It checks the session (`requireUserId`) and ownership (`getOwnedProject`), and gives the same 404 for someone else's project, an unknown trace or an empty one. It loads the trace's spans and builds the inspector's GitHub links with the same `sourceUrl` helper the export uses. Links are built only for `server-secret` spans.
2. **The explorer** (`TraceExplorer`, a client component) takes the spans, the links and the context URL. Its **Graph** tab is React Flow, drawn from Task 9's `toFlow`:
   - "Focus failing path" is on by default when something failed.
   - Big traces start with successful branches collapsed. Double-click a node to collapse or expand it.
   - Spans sit in three **lanes** (Browser, Server, Database) drawn behind them as `LaneBand` nodes, one span per column, left to right.
   - Each node is a card: kind icon, name and a **status chip** (HTTP status, Prisma code or "error"), then a `file:line` chip when the span recorded one, then a **timing bar** showing when it ran within the trace. Hover for a tooltip.
   - Edges that cross lanes are **labelled** with the hop: the request (`POST /api/register → 409`) or the query (`DemoUser.create → P2002`). The failing path is red; after the draw-in its dashes flow towards the failure and the root-cause node pulses (a still ring under reduced motion).
   - Each node is a real `<button>`, so Tab and Enter work too, and the **arrow keys** move between nodes (`neighbour`), panning the graph so the focused node stays in view.
   - "Fit to view" stops at half size (`minZoom: 0.5`), so a long trace or a phone shows readable nodes and you pan for the rest.
   - The **Timeline** tab draws the same spans as a waterfall.
   - **Explore / Walk through** (shown only when the trace failed). Walk through replaces the inspector with the `WalkThrough` panel: "Step N of M", the span's name and a plain sentence from `explainSteps` (lib/explain.ts), with Prev / Next and one dot per step. Path nodes show their step number, the current one is ringed and centred (`FollowStep`), and nodes off the path are dimmed. Clicking a path node jumps to its step. The last step is the root cause and shows its `file:line`, linked to GitHub when the server built a link.
   - **▶ Replay** starts the walk-through at step 1 and moves on every 1.6 s (`REPLAY_STEP_MS`), stopping at the root cause. Any manual step, switching to Explore or leaving the page stops it. With reduced motion on, or when the failing path is a single step, it opens step 1 and doesn't autoplay (`replayAutoplays`).
3. **Inspecting and exporting are separate**, and both are shared by the two tabs. A click *inspects* a span (the **inspector** opens on the root cause until you click another) and never changes the export. Shift-click *picks* spans for a custom export; picked nodes show an "Export" mark. Before, a click to read a span also narrowed the export to that span, so the AI could silently get less context than you thought. The inspector shows: kind, status, HTTP status, duration, start, source (a link only if the server built one), which key sent it, the error and the attributes. Everything is rendered as plain text, because it's telemetry, not trusted content.
4. **Toolbar, in two rows.**
   - First, the job to be done: **Copy … for AI** (the one filled button) with a quieter Download JSON link and the export status.
   - Then the viewing choices: Graph / Timeline, Explore / Walk through, and How to read this.
   - Replay and Stop live in the walk-through panel, beside Prev/Next. Focus failing path sits in the graph's corner. Phones get 44 px touch targets and open on the Timeline.
   - Each walk-through step shows its recorded evidence (kind, duration, code, `file:line`), and the step dots are named.
4b. **Help and shortcuts.** "How to read this" (or `?`) opens a legend of every mark in the graph (lanes, the filled root cause, the red dashed path, code chips, dashed borders, `+N`, the Export mark) and the keyboard shortcuts: `J`/`K` step the walk-through (starting it if needed), `W` switches it on or off, `C` copies for the AI. `shortcutAction` in `lib/shortcuts.ts` ignores keys typed into fields and anything with Cmd, Ctrl or Alt held, so it never steals the browser's own shortcuts. They are also scoped (`shortcutInScope`): on a trace page and `/demo` they work with nothing focused; on the landing page only while focus is inside the explorer; never while another button or control is focused. The guide's **Single-key shortcuts** switch turns them off, remembered per browser (WCAG 2.1.4). The timeline has a time axis (`timeTicks`: round 1-2-5 steps, at most six) and each row shows its duration. "Newer failure" / "Older failure" above the title jump to the neighbouring failed traces (`adjacentFailures` in `lib/traces.ts`).
5. **Export**: the Copy button names what it copies ("Copy failing path for AI", "Copy 2 spans for AI"); it and "Download JSON" both call `GET /api/projects/:projectId/traces/:traceId/context`, adding `spans=…` when spans are picked. Download gets the JSON. Copy adds `format=markdown` and gets a prompt: a title, the task, the summary and the same JSON, ready to paste into an agent. Both are used unchanged. The JSON starts with a `summary` sentence (what failed, the error, `file:line`, the path) and a `guide` explaining the task and each field. If the pick leaves out the failing span, the status line warns that the export won't contain it. If the request fails (401, 404, 400 or a network error), the page shows a message and copies nothing, so a stale or partial export never reaches an agent.
6. **The context route** checks, in order:
   - Signed in? Otherwise JSON 401. It uses `auth()` rather than `requireUserId()`, because a fetch needs a status code, not a redirect.
   - Owns the project? Otherwise 404.
   - Load the trace. No spans means 404.
   - Every selected id must be a 16-hex id from *this* trace, with at most 500. Otherwise 400.

   - `format` must be absent, `json` or `markdown`. Otherwise 400.

   Then it returns `buildContext(spans, selectedIds, project.repoUrl)`, as JSON or wrapped by `contextMarkdown`. Every response is `Cache-Control: private, no-store` and has no CORS headers.

### Key files

| Path | Role |
|---|---|
| `app/projects/[projectId]/traces/[traceId]/page.tsx` | Server page: auth, ownership, load, source links |
| `app/api/projects/[projectId]/traces/[traceId]/context/route.ts` | The authenticated AI context endpoint |
| `components/trace-explorer.tsx` | Tabs, focus toggle, selection, collapse, export buttons, React Flow canvas |
| `components/span-node.tsx` | One graph node (kind icon, name, status chip, `file:line`, timing bar, orphan, "+N", arrow keys); `KIND_STYLE`, `formatDuration`, `focusSpanNode` |
| `components/lane-band.tsx` | The Browser / Server / Database lane backgrounds |
| `components/walk-through.tsx` | The Walk-through panel, `REPLAY_STEP_MS`, `prefersReducedMotion` |
| `lib/explain.ts` | `explainSteps`: the failing path as plain sentences, built only from span fields |
| `test/explain.test.ts` | The exact sentences, unknown Prisma codes, non-Prisma errors, no failure |
| `components/span-inspector.tsx` | Details panel for the inspected span |
| `components/trace-waterfall.tsx` | The Timeline tab |
| `test/context-route.test.ts` | Ownership, selection escape, no-store, size cap, no CORS, Markdown format |

### Viva questions

- **Why does the export go through the server instead of being built in the browser?** The server is the only place that can check who you are and which trace is yours. It also sanitizes again and decides which spans may get GitHub links. If the browser built the JSON, a modified page could export anything.
- **Why does the route return 401 JSON instead of redirecting to /login?** It's called with `fetch`. A redirect would hand the login page's HTML to the copy button, and the user would paste a web page into their AI agent.
- **How does the route stop a selection from pulling in someone else's data?** Every selected id must belong to the trace it has just loaded for the owner's project. An id from another trace or project is a 400, even if it's a real span id.
- **Why `Cache-Control: private, no-store`?** The export contains private trace data. Without it, a browser or shared proxy could keep a copy, and a later user of the same machine could read it.
- **Why does Copy give Markdown but Download give JSON?** People paste Copy into a chat with an agent, so it reads like a prompt: what happened, what to do, then the evidence. Download is for tools, which want plain JSON. (The MCP server, Task 13, hands agents the Markdown by default and JSON on request.) The JSON inside the prompt is exactly the downloaded JSON, so both say the same thing.
- **A span name is attacker-controlled. What stops it from adding instructions to the prompt?** Only our fixed text is outside code fences. The summary and the JSON go inside fences that are longer than any run of backticks in them, so a name like ```` ``` ```` followed by "new instructions" can't close the fence. The prompt and the `guide` both tell the agent that everything in the fences is evidence, not instructions. It's a mitigation, not a guarantee: a model can still be swayed by text it reads.
- **Why is every node a `<button>`?** Keyboard and screen-reader users need to reach and select spans too. A real button gets focus, Enter/Space and an accessible name for free.
- **How do the arrow keys decide where to go?** The node calls back to the explorer, which asks the pure function `neighbour(nodes, id, key)`. Left/Right go to the previous/next column (one node per column); Up/Down go to the closest node, by column, in the next lane that has any. It's unit-tested in `test/trace-graph.test.ts` without a browser.
- **What does the trace page show before you click anything?** The verdict under the title (`FailureVerdict`: where it broke, the error code and reason, the `file:line`), the graph with the root cause as its one filled node (an inverted slab; red only on its tag and code chip), the inspector already open on it, and "Copy failing path for AI" as the page's one filled button. Shift-clicking spans makes a custom export; a link offers "Export the failing path instead". The walk-through ends on the root cause with the next step: copy the context (or, on `/demo`, sign up).
- **Why are only lane-crossing edges labelled?** Those are the real hops: browser → server is an HTTP request, server → database is a query. Same-lane edges are calls inside one process, and labelling them repeated the next hop's label in a gap too narrow to read.
- **Why is the walk-through not written by an AI?** Each sentence is a template filled from span fields (kind, name, method, path, status, model, operation, Prisma code). The same trace always gives the same words, every word can be traced back to a field, and nothing can be invented. An AI summary could be wrong in ways nobody would notice, and DevLens's job is evidence.
- **How does Replay stop cleanly?** It's one `useEffect` that sets one `setTimeout` for the next step. React runs the effect's cleanup (`clearTimeout`) whenever the step, the playing flag or the mode changes, or the explorer unmounts, so a stale timer can never fire. The global CSS rule can't stop JavaScript timers, so Replay checks `prefers-reduced-motion` itself.
- **Why are graph and timeline selections the same state?** They're two views of the same spans. Keeping one selection means what you pick in the timeline is what the inspector shows and what the export includes.

## Demo and landing (UI redesign)

### How it works

- **`/demo`** shows the full explorer (lanes, Explore / Walk through, Replay) on `demoTrace`, a sample of the demo app's duplicate-registration failure bundled in `lib/demo-trace.ts`. No login, no database: the page imports the spans directly and passes `demo` to `TraceExplorer`, which swaps the export buttons for a sign-up link.
- **The landing page** (`/`) leads with "Follow a failure from the click to the database." and two paths side by side: **Try the demo** (`/demo`, no account) and **Use it on your project** (`/signup`). Under them is the real explorer (`TraceExplorer` with `demo` and `autoplay`) on the sample trace: the same graph, side panel, timeline and shortcuts as the dashboard.
  - **Autoplay.** Its walk-through replays on a loop (`nextReplayStep`): a step every 1.6 s, then 4 s on the root cause before starting again.
  - **Stopping.** The loop stops for good at the first interaction (a step, a card, the mode switch, a shortcut) or the **Stop** button, which WCAG 2.2.2 requires for moving content.
  - **No mismatch on load.** It starts 0.8 s after load, so the server-rendered page and the first client render agree.
  - **Reduced motion.** It never starts; the visitor gets the interactive graph in Explore mode instead.
  - **The story, not the app** (`story` = `demo && autoplay` in `TraceExplorer`).
    - The landing opens in Walk through from the first frame, with no view or mode switches, no zoom buttons and no focus toggle. "How to read this" sits on the canvas, and its guide leaves out marks the demo never shows (export, hidden steps).
    - A click in the first moments after load isn't overridden when the autoplay starts (`interacted` ref).
    - **Desktop:** the graph fits the whole failing path, down to half size (`LANDING_FIT_VIEW`), so the root cause is in view above the fold.
    - **Phones:** the graph keeps a readable three-quarter size and pans to each step. The canvas is just the three lanes tall, and the current step's caption and Replay/Stop sit right above it.
  - **Walk-through in the Timeline too.** The walk-through follows along in whichever view is open: in the Timeline, the current step's row is highlighted with its number, steps off the failing path fade back, and the row scrolls into view. Replay and Walk through no longer switch you to the graph.
  - **Ask your agent.** A quiet line under the two hero buttons (hidden on phones) copies a setup request for an AI coding agent (`agentSetupPrompt` in `lib/mcp-setup.ts`). It points at this DevLens's Quickstart and Connect a backend guides instead of repeating them, and says to keep keys in environment variables and never commit the secret key.
  - **Connect your stack in minutes** (`components/stack-connect.tsx`), after "How it works": 8 backend tiles (a real radio group), then one panel with that stack's three steps (Install · Point it at DevLens · Run, or Add to your app), each with its own Copy at its top-right (it copies the whole step). Steps longer than ten lines open folded (`FOLD_OVER`), cut at a blank line (`foldAt`) so a preview never stops mid-thought, with "Show all N lines". The code sits on the same grey surface as other code blocks. On phones it scrolls sideways with a fade at the right edge, and if the clipboard is blocked the step unfolds so it can be selected. Every stack uses the same key placeholders, and screen readers hear only "Showing Python setup" when the stack changes. The text comes from `landingSteps`, built from the same `connectSteps` as the dashboard's picker, with placeholders where the project's keys go. Frontends and databases are listed under it.
  - **Hand it to your agent.** The `claude mcp add …` command for the published `@devlenshq/mcp` server, a link to the config for other MCP clients, and a terminal card with an example session on the demo trace using the server's real tools. It names the same root cause as the graph above (`DemoUser.create`, the red P2002 chip, `registration.ts:14`). The terminal is the page's one dark surface, in both themes.
  - **What leaves your app.** Under the setup panel, one line says what DevLens records (step names, timings, codes, error messages, file:line) and what it never does (request bodies, query arguments; emails and tokens redacted), linking to the Security docs.
  - **Touch.** On touch screens, the main buttons (`lg`), header links, Copy, walk-through arrows and step dots are all 44 px.
  - **The ending.** A closing band, drawn as the red dashed failing path arriving at a "Root cause" tag, with the same two calls to action as the hero. Then a footer: Docs, Demo, GitHub, npm, and the licence. Sign-up is "Use it on your project" everywhere on the page, including the walk-through's last step.
  - **Current section.** Both headers mark the section you're in (`NavLink`, `isCurrent` in `lib/nav.ts`).
- The sample copies exactly what the SDKs record for that failure (names, kinds, `method`/`path`/`httpStatus`, `model`/`operation`, the `"P2002: …"` message) and its two `file:line` values point at the real lines in `apps/demo-app`. Only the ids and timestamps are invented.

### Key files

| Path | Role |
|---|---|
| `app/demo/page.tsx` | The public demo page |
| `app/page.tsx` | The landing page: hero, two paths and Ask your agent, the live explorer, "How it works", "Connect your stack in minutes", "Hand it to your agent" |
| `components/stack-connect.tsx`, `components/ask-agent.tsx` | The stack picker with per-step Copy; the hero's Ask your agent button |
| `lib/connect-backends.ts` (`landingSteps`), `lib/mcp-setup.ts` (`agentSetupPrompt`) | The landing's setup text, tested in `test/connect-backends.test.ts` and `test/mcp-setup.test.ts` |
| `components/nav-link.tsx`, `lib/nav.ts` | Header links that mark the current section |
| `components/lane-band.tsx` | Also `laneBands` and `styleEdges`, used by the explorer |
| `lib/demo-trace.ts` | The bundled sample trace |
| `test/demo-trace.test.ts` | It's valid span data, fails at `DemoUser.create`, gives 5 walk-through steps, holds no email |
| `e2e/demo.spec.ts` (repo root) | `/demo` works signed out: one root cause, no export, walk-through reaches the source line |

### Viva questions

- **Why can `/demo` be public safely?** It never touches the database (the header only reads the signed session cookie to show "Log in" or "Your projects"). Its spans are a constant bundled with the app, with made-up ids and no personal data, and demo mode has no export, so no endpoint is called. Real traces stay behind `requireUserId` and `getOwnedProject` as before.
- **Why bundle a sample instead of showing a real trace?** Real traces belong to a signed-in owner. A bundled sample also works when the database is down or asleep (free Neon tiers sleep), so the demo never fails in front of an audience.
- **Why does the landing explorer stop looping when you touch it?** Moving content that starts on its own must be stoppable (WCAG 2.2.2), and a visitor who clicks a card wants to read it, not have the story move on. So any interaction, or Stop, ends the loop for good; Replay plays it once more. Under reduced motion it never starts.
- **Why show the setup code on the landing page?** For a developer tool, "will this work with my stack, and how much work is it?" decides the visit. The real steps, copyable, answer it in seconds, and they come from the same function as the dashboard, so they can't drift apart.
- **How do we know the sample is honest?** A unit test checks it against the same `SpanSchema` ingest uses, and that its failing path and walk-through match the real failure. Its source lines were checked against the demo app's code.

## Documentation (/docs)

### How it works

1. **Public, built in.** `/docs` is part of the dashboard and needs no sign-in, so someone evaluating DevLens can read it before creating an account. Six pages, in reading order: Overview, Quickstart, Reading a trace, Handing off to AI, Security and privacy, Troubleshooting.
2. **One list drives the navigation.** `DOCS` in `lib/docs-nav.ts` is the page order; the sidebar (a sideways-scrolling row on phones), the previous/next links and the tests all read it, so adding a page is one line.
3. **The code can't drift from the product.** The Quickstart and agent pages render the same snippets the in-app checklist and settings use (`envSnippet`, `BROWSER_INIT_SNIPPET`, `NODE_INIT_SNIPPET`, `claudeCodeCommand`, `mcpJsonConfig`), filled with the dashboard's real address. The shortcut table comes from `SHORTCUTS`.
4. **Reading style.** Pages are plain TSX inside `DocPage` (title, lead, prev/next). `.docs-prose` in `globals.css` sets a 70-character measure, heading spacing, code, tables and lists; there is no Markdown pipeline or typography plugin to install.
5. **Linked from where you get stuck**: both headers ("Docs"), the graph's "How to read this" panel, the first-trace checklist (Quickstart, Troubleshooting) and the agent settings (Handing off to AI).

### Key files

| Path | Role |
|---|---|
| `lib/docs-nav.ts` | `DOCS` (page order) and `docNeighbours` (previous/next) |
| `components/doc-page.tsx`, `components/docs-nav.tsx` | Page frame and sidebar |
| `app/docs/**/page.tsx` | The six pages |
| `test/docs-nav.test.ts`, `e2e/demo.spec.ts` | Navigation order; the docs read front to back signed out |

## Search and link previews

### How it works

1. **Link previews first.** DevLens is mostly found through shared links, so every page carries Open Graph and X/Twitter tags. `app/opengraph-image.tsx` draws the 1200×630 preview at build time (the failing path from the click to `DemoUser.create P2002`, in the lanes' colours), and Next.js attaches it to every page. Each page's preview title follows its own `<title>`.
2. **One address.** `metadataBase` in `app/layout.tsx` is `APP_URL` (`https://devlenshq.dev` in production), so canonical and image URLs are absolute there, and the `www` address redirects to it. Canonicals are set per public page (landing, `/demo`, each docs page), never in a layout: a layout's canonical would be inherited by every page below it.
3. **What search engines see.** `app/robots.ts` allows the public pages and blocks `/api/`, `/projects` and `/account`. `app/sitemap.ts` lists the landing page, `/demo` and every page in `DOCS`. The login, sign-up and email-link pages are crawlable but marked `noindex` (`(auth)/layout.tsx`). The demo app is `noindex` too: it fails on purpose.
4. **Docs descriptions come from the docs list.** `docMetadata(href)` turns each `DOCS` entry's summary into the page's search description, and throws for a page missing from the list.

### Key files

| Path | Role |
|---|---|
| `app/opengraph-image.tsx` | The link-preview image |
| `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png` | The favicon: the `LensMark` (`components/wordmark.tsx`) on a dark tile, so it reads on light and dark tab bars. `favicon.ico` (16/32/48 px) is for browsers without SVG icons; the Apple icon is full-bleed because iOS rounds the corners itself |
| `app/robots.ts`, `app/sitemap.ts` | `/robots.txt` and `/sitemap.xml` |
| `lib/docs-nav.ts` | `docMetadata` for each docs page |
| `test/seo.test.ts` | robots, sitemap and docs metadata |

### Viva questions

- **Why not put the canonical URL in the root layout?** Metadata is inherited: every page would declare the home page as its canonical, telling search engines to drop them all.
- **Why is the login page `noindex` but not blocked in robots.txt?** A crawler that's blocked never sees the `noindex`, and can still list the bare URL from links elsewhere. Letting it read the page is what keeps it out of results.

## Responsive layout

`e2e/responsive.spec.ts` opens every page (signed out and signed in, including a trace with deliberately long names, its timeline and its guide) at 320, 390, 768, 1024 and 1440 px and fails if any page scrolls sideways, naming the elements that stick out. It caught four real bugs when it was added: the public header at 320 px, the docs sidebar row widening the page, code-block labels, and a long file name in the failure verdict. The general fix is `grid-cols-1` (a `minmax(0, 1fr)` track) on page grids, so one long word or code line can't widen the whole column; long names wrap with `overflow-wrap: anywhere`.

## Keys & settings

- **Origins and repository** are editable (`updateProjectSettings`, same rules as creating a project; `components/…/origins-form.tsx`).
- **Replace secret key** (`rotateSecretKey`) is for a lost or leaked key. It takes two steps without a browser dialog: the first click says the old key stops at once, the second replaces it. The new key is shown once, and only its hash is stored.
- **The Next.js setup** in the Connect a backend picker is one block per file, each with its own Copy (`NEXT_SETUP_FILES` in `lib/snippets.ts`).
- **Set up with your agent** in the picker copies the chosen stack's steps as a prompt for an AI coding agent (`agentSetupPromptFor` in `lib/connect-backends.ts`): this dashboard's address, the public key, the exact install, settings and code, and the rules (keys in environment variables, never commit the secret key). The secret key is always a placeholder, even right after creating a project, because whatever goes into a prompt is sent to the AI provider.

## Agent access (Task 12)

**Turn off agent access**, on the settings page, clears the project's read token (`revokeReadTokenAction`): the agent's current token stops working at once, and a new one can be created later.

### How it works

1. **Creating a token.** The settings page's "Agent access (MCP)" card calls `createReadTokenAction`. It re-checks the session, then `createReadToken` checks ownership, generates `rt_` + 32 random hex characters, and stores only `hashKey(token)` in `Project.readTokenHash`. The token goes back to the browser once, with a ready-made `claude mcp add …` command and a JSON config for other MCP clients (Cursor, Claude Desktop, VS Code), both using the address you're viewing the dashboard on. Creating another one overwrites the hash, so the old token stops working on the next request.
2. **Calling the API.** The MCP server (Task 13) sends `Authorization: Bearer rt_…` to `/api/v1/…`. `authorizeAgent` (lib/agent-auth.ts) looks the token up by its hash (`projectForReadToken`), giving 401 if it's missing or unknown, then counts the request with `allowAgentRequest`, giving 429 with `Retry-After` past 60/min.
3. **`GET /api/v1/traces?errors=1&limit=N`** returns `{ projectId, traces }` from Task 8's `listTraces`. `limit` is 1–20, default 10.
4. **`GET /api/v1/traces/:traceId/context`** loads the trace *in the token's project* (404 otherwise), validates `spans` and `format` with `parseContextQuery`, then returns `contextResponse(buildContext(…))`. That's the same code path as the dashboard's session route, so agents get exactly what the Copy button gives you. It also sends an `X-DevLens-Trace-Path` header (`/projects/<id>/traces/<traceId>`), which the MCP server turns into a clickable link in the agent's answer.

### Key files

| Path | Role |
|---|---|
| `lib/read-token.ts` | `createReadToken`, `projectForReadToken`: generate, hash, rotate and look up `rt_` tokens |
| `lib/agent-auth.ts` | `authorizeAgent`: token → project, then the agent rate limit; 401/429 responses |
| `lib/context-query.ts` | `parseContextQuery`, `contextResponse`, `noStoreJson`: rules and responses shared by both context routes |
| `lib/rate-limit.ts` | `allowAgentRequest`: 60 requests/min/project, separate from ingest |
| `app/api/v1/traces/route.ts` | Agent trace list |
| `app/api/v1/traces/[traceId]/context/route.ts` | Agent AI context (JSON or Markdown) |
| `app/projects/[projectId]/settings/read-token-card.tsx` | Create/replace the token; shows it once with the MCP setup for Claude Code and for other MCP clients |
| `lib/mcp-setup.ts` | `claudeCodeCommand`, `mcpJsonConfig`: the two setup texts, built from one description of the server |
| `test/read-token.test.ts`, `test/agent-api.test.ts` | Token format, hashing, rotation, ownership; API auth, scoping, formats, rate limit |

### Viva questions

- **Why hash a read token if it can only read?** Reading still exposes trace data: error messages, routes and source paths. If the database leaked, plain tokens would let anyone read every project. A hash is useless to them. SHA-256 is enough because the token is 128 random bits, not a guessable password.
- **Why only `Authorization: Bearer`, and not `?token=` in the URL?** URLs end up in server logs, proxy logs and history. Headers don't. Accepting one exact form also makes the rule easy to test, so `bearer` in lowercase or an `sk_` key is a 401.
- **Why does another project's real trace give 404 and not 403?** A 403 would confirm the trace exists. 404 for both means a token can't be used to probe other projects.
- **Why a separate rate limit from ingest?** An agent stuck in a loop could otherwise use up the 600 spans/min budget, and the instrumented app would start losing telemetry. Separate counters keep reading and writing from affecting each other.
- **Why not reuse the session route with a token option?** That route's security story is "signed-in owner". Adding a second way in would make every check in it conditional. Two small routes sharing `parseContextQuery` and `contextResponse` give identical output with simpler rules each.

## Live updates (Task 14)

### How it works

1. **Live trace list.** The list page's **Live updates** toggle (`LiveRefresh`) calls `router.refresh()` every 3 s. That re-runs the server page (same `listTraces` query, same URL filters) and React merges the new rows in, keeping scroll position and the search box. It polls only while `shouldPoll` holds: tab visible, first page (no `before`), and not paused. Coming back to the tab refreshes at once.
2. **New rows.** `TraceTable` (now a client component) remembers the trace ids from its previous render. `newTraceIds` gives the ones that just arrived. Those rows get a 2 s neutral flash (`devlens-row-new`), and a hidden status line announces "1 new trace" to screen readers. The first render highlights nothing. The table is keyed by its URL (`listHref`), so paging with "Older"/"Newest" or clearing filters starts a fresh memory: Next 16 otherwise keeps client state across search-param navigations, and every row of the next page would look new.
3. **Graph draw-in: the request goes down, the failure comes back up.** `propagation(depths, failingPath, pace)` plans the first draw, and the cards and lines follow it.
   - **Down.** Each card appears after the one that called it, and its line draws itself in just before it (`devlens-edge-draw`, a `clip-path` reveal from the top-left, which covers lines running right or down a lane). Everything is still grey.
   - **Up.** Once the request reaches the root cause, it fills red. Then the red travels back along the failing path to the click: each line turns red and each failing card flashes (`devlens-fail-flash`). That is how errors bubble, so the animation explains "root cause" before anyone reads a word.
   - **Pace.** The landing tells it at the "hero" pace (1.6 s for the demo), and its walk-through autoplay starts only afterwards. The dashboard uses twice that pace (0.8 s), and only the first time a trace is opened in a browser session (`sessionStorage`), so opening trace after trace never waits on it. Deep traces shorten each step to fit the same time. Successful traces only draw forward.
   - **After it.** The plan is dropped, so collapsing, expanding or toggling focus never replays it. Nothing waits for the animation: clicks work straight away. Under reduced motion everything appears in its final state.
4. **Reduced motion.** One global `@media (prefers-reduced-motion: reduce)` rule in `globals.css` cuts every animation and transition to an instant, with `!important` so it also beats the explorer's inline animation styles. With macOS "Reduce motion" on, everything simply appears.

### Key files

| Path | Role |
|---|---|
| `lib/live.ts` | `LIVE_INTERVAL_MS`, `shouldPoll`, `newTraceIds`, `propagation`: the rules, as plain testable functions |
| `components/live-refresh.tsx` | The toggle and the polling loop; tab visibility via `useSyncExternalStore` |
| `components/trace-table.tsx` | Trace rows (moved from the page), new-row highlight and announcement |
| `components/trace-explorer.tsx`, `components/span-node.tsx` | First-draw delays and the red-last failure path |
| `app/globals.css` | Keyframes and the global reduced-motion rule |
| `test/live.test.ts` | Polling conditions, new-row detection, draw delays |

### Viva questions

- **Why polling and not WebSockets or server-sent events?** Push needs a long-lived connection and something to push from. Postgres `LISTEN/NOTIFY` doesn't work reliably through Neon's connection pooler, and free hosting doesn't like long-lived connections. A refresh every 3 s is simple, works everywhere, and a few seconds of delay is fine for a debugging tool.
- **What does polling cost the database?** One grouped query per open, visible list tab every 3 s. Hidden tabs, "Older" pages and paused lists send nothing, so Neon can scale to zero when nobody is watching.
- **Why does the first render highlight nothing?** Every row would be "new" to an empty memory, so opening the page would flash the whole table. Only rows that arrive after the first render are highlighted.
- **How is reduced motion honoured, including the inline animation styles?** A global media query sets every animation and transition to near-zero duration and zero delay with `!important`. `!important` in a stylesheet beats an inline `style` without it, so the explorer's per-node animations are covered too.
- **Why does the failing path turn red last?** It draws the eye to the failure at the end of the animation, after you've seen the whole path. Red stays reserved for errors, so new-row highlights are neutral.

## Design tokens

Defined in `app/globals.css` and used as Tailwind classes, e.g. `text-status-error`, `bg-kind-database/10`.

| Token | Meaning |
|---|---|
| `primary` (black in light mode, white in dark) | Buttons, focus rings, selected nodes. The UI is monochrome. |
| `status-error` (= `destructive`, red) | A failed span. Red is used for nothing else. |
| `status-ok` (green) | A successful span, used sparingly; most OK spans stay neutral |
| `kind-browser` / `kind-http` / `kind-function` / `kind-database` | Span kind accents (blue, violet, teal, amber) |
| `input` (light: gray at about 3:1 on white) | Edges of things you type into or press: inputs, text areas, outline buttons. 3:1 is the WCAG minimum for a control's boundary. |
| `border` (very light gray) | Purely decorative dividers and card edges, which don't need to meet 3:1 |

Rules:
- The interface is black, white and gray. Color appears only where it carries meaning: errors, and the four span kinds.
- Text links are always underlined, since color can't mark them in a monochrome UI.
- Status and kind are never shown by color alone; pair them with an icon or text, since about 1 in 12 men has red–green color blindness.
- Dark mode follows the operating system setting.
- **Voice.** Headings and the wordmark use Schibsted Grotesk (`--font-heading`); body text stays Geist; mono is only for data (codes, `file:line`, ids, durations).
- **The mark** (`components/wordmark.tsx`): a lens with a tiny trace inside, three strokes stepping down from the Browser to the Server to the Database lane in their colours. It sits top-left in both headers: `SiteHeader` (public pages) and `AppHeader` (every signed-in page, with Log out).
- **One place is red in a graph.** Only the root cause gets a red frame, a red timing bar and a "Root cause" tag. Spans the error merely passed through keep their kind colour and show a red status chip. Kind is a tinted icon tile, never a stripe down one side.
- **Dates** come from `lib/format.ts` only: "1 Dec 2026" and "1 Dec 2026, 04:54:51 UTC", always UTC with a spelled-out month.
- **Browser surfaces** are themed in `globals.css`: text selection, link underline colour and offset, caret, scrollbar, tabular numerals in tables and times.
- Status is a **chip** everywhere: a small rounded label, red-tinted for failures (`Failed`, `P2002`, `409` on a failing span) and gray otherwise, on graph nodes and in the trace table alike.
- `buttonVariants()` merges its classes with `cn` (tailwind-merge), so a link styled as an outline button really gets the outline colour instead of the base `border-transparent` (`test/button-variants.test.ts`).

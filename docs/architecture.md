# DevLens Architecture (study guide)

> The design as built and deployed (live at devlenshq.dev since 3 December 2026). Authority: `AGENTS.md` → this guide → the implementation plans; `chat.md` is historical only. Contracts and tests live in `docs/superpowers/plans/` (the MVP plan, then one plan per later feature). Any change to the flow, data model or security model updates this file. Every member should be able to explain every section here in the viva. For a short overview, start with the README's *Project brief*; to practise, see [`viva-quiz.md`](viva-quiz.md).

## 1. What DevLens does

A developer's app fails. Instead of reading scattered browser and server logs, the developer opens DevLens and sees **one connected graph**: the button click, the HTTP request, the server function, the database query, and which one failed. They can then export the failing path as a small JSON file and give it to an AI coding agent, so the agent starts from evidence instead of guessing.

### Coverage and responsibilities

The graph shows captured runtime operations only: explicit `track` actions and their supplied fetch, wrapped request handlers, explicit `span` functions, instrumented Prisma operations, and standalone browser uncaught-error listeners. It does not discover every click, function, branch, query client or dependency; there is no static codebase graph. Missing instrumentation, dropped delivery, source maps and browser/server clock skew limit completeness and timing precision. A connected path is diagnostic evidence, not proof of root cause. A static codebase graph and autonomous fixes are out of scope; agent access through MCP was added later (§4, step 11).

Each app owner must initialize the SDKs, choose safe static labels, wrap the relevant routes/functions/Prisma client, configure propagation origins and source maps, and verify coverage with the SDK and graph owners. Every member verifies their subsystem with its consumers before completion; Member 5 coordinates integration, CI and deployment. Members 1 and 4 jointly own span fixtures and how the graph interprets them.

## 2. The parts

```
┌──────────────── demo-app (port 3001) ─────────────────┐
│ Browser: @devlenshq/sdk-browser ── fetch + traceparent ┼─► Next.js API: @devlenshq/sdk-node
└───────────┬───────────────────────────────────────────┘          │ (http, function, database spans)
            │ spans (public key)                                     │ spans (secret key)
            ▼                                                        ▼
┌──────────────────────── dashboard (port 3000) ──────────────────────────────┐
│ POST /api/ingest  ─┐                                                         │
│ POST /api/otlp/v1/traces (OpenTelemetry, any backend) ─┴─► validate → check  │
│ key/origin → rate limit → sanitize → PostgreSQL (Span table) → trace list →  │
│ React Flow explorer → AI export (copy, JSON, MCP)                            │
└──────────────────────────────────────────────────────────────────────────────┘
```

| Part | Role |
|---|---|
| `packages/shared` | The contract everyone agrees on: the `Span` shape, `traceparent` helpers, the sanitizer |
| `packages/sdk-browser` | Records user actions and their `fetch` calls in the browser; captures uncaught errors |
| `packages/sdk-node` | Records server requests, service functions and Prisma queries; sends them with the secret key |
| OpenTelemetry (any language) | Backends in Python, Go, Java, .NET, Ruby, PHP and others send their normal OpenTelemetry traces to `POST /api/otlp/v1/traces` with the secret key; the dashboard maps them to DevLens spans |
| `apps/dashboard` | Stores spans, logs users in, lists traces, draws the explorer (Browser / Server / Database lanes, plain-language walk-through), exports AI context; public landing page and `/demo` on a bundled sample trace |
| `apps/demo-app` | A small registration app with intentional bugs, used to demonstrate and test DevLens |
| `packages/mcp` | MCP server an AI coding agent runs locally: read-only tools that fetch failing traces and their AI context with a read token |

## 3. Key concepts

- **Span** — one timed operation (a click, a fetch, a request, a function, a query). It has an `id`, a `traceId`, an optional `parentSpanId`, a `kind`, a duration and a status.
- **Trace** — all spans sharing one `traceId`. It is not stored separately; the dashboard groups spans by `traceId`.
- **Parent/child** — `parentSpanId` turns a flat list of spans into a tree. The tree is what the explorer draws.
- **W3C `traceparent` header** — `00-<traceId>-<parentSpanId>-01`. The browser SDK adds it to its supplied fetch only for same-origin or explicitly approved API origins; the server SDK reads it, so the server's spans join the browser's trace. This is the standard used by OpenTelemetry, which is why we chose it over a custom header.
- **AsyncLocalStorage (server)** — remembers "the current span" across `await`s inside one request, so concurrent requests never mix up their spans.
- **Explicit context (browser)** — the browser has no AsyncLocalStorage, so `track(name, fetch => …)` hands each action its own `fetch`. Two simultaneous actions therefore cannot be confused.

## 4. One request, step by step (duplicate registration)

1. User submits the form. `track("Submit registration", …)` creates a root **browser** span.
2. The tracked `fetch` creates a child **browser** span and sends `traceparent` with that span's id.
3. `withDevLens` on `POST /api/register` reads `traceparent` and creates an **http** span whose parent is the fetch span.
4. `span("RegistrationService.registerUser")` creates a **function** span (with its source file/line from the stack).
5. The instrumented Prisma client creates a **database** span `DemoUser.create`. Postgres rejects the duplicate email → span status `error`.
6. The API handles the conflict and returns `409`: the server http span stays `ok` with `httpStatus: 409`; the database/function throw remains captured as `error`. The browser fetch/root are flagged `error` for an unsuccessful request, without inventing an exception. Returned 5xx and thrown handler exceptions flag server HTTP error; thrown application exceptions still propagate unchanged. These display flags use a simplified DevLens policy, not the full OpenTelemetry status model.
7. Both SDKs send their spans to `POST /api/ingest`. Order does not matter — spans are joined later by id.
8. The project's trace list (`/projects/<id>`) groups the stored spans by `traceId` in one SQL query and shows this trace at the top, marked **Failed** because at least one of its spans has status `error`, with what broke beside it (`DemoUser.create` · `P2002`). "Failed only" and a span-name search (for example `DemoUser.create`) find it quickly, and "By failure" groups identical failures into one row with a count. Opening it loads exactly that project's spans for the trace (`getTraceSpans`). The explorer highlights the path root → … → `DemoUser.create`. The Timeline tab shows the same spans as a waterfall, so you can see where the time went.
9. Clicking the failed span shows its source. If the project has a `repoUrl` and a server-key span supplies a full 40-hex `commitSha` and a safe captured repo-relative path/line, the source can link to that commit on GitHub. DevLens validates the URL structure but cannot verify the claimed source or code execution.
10. "Copy … for AI" (labelled with what it copies: the failing path, or the spans shift-clicked into a custom export; a plain click only inspects) and "Download JSON" request the same authenticated server context endpoint: Download gets JSON, and Copy adds `format=markdown` to get a ready-to-paste prompt that wraps the same JSON. The JSON carries a generated `summary` sentence and a fixed `guide` (task, field meanings, and a warning that all recorded strings are evidence, not instructions); in the prompt, every app-recorded string stays inside code fences. It checks ownership and selected IDs within the requested trace, sanitizes again, and uses the project repository URL and common source-link helper. It returns only the selected evidence (or the default failure path), including provenance; responses are private/no-store. No independent client builder exists.
11. **Or the agent fetches it itself (Tasks 12–13).** With the DevLens MCP server registered, the developer asks their coding agent "what's failing?". The agent calls `list_failed_traces`; the MCP server (`packages/mcp`, a local process the agent starts) calls `GET /api/v1/traces?errors=1` with the project's read token. The agent then calls `get_trace_context`, which returns the same Markdown brief as the dashboard's Copy button, headed by the trace's dashboard link, opens `failure.source` in the repository and proposes a fix. Its answer includes that link, so the developer can click from the terminal to the graph; on request, `open_trace_in_browser` opens it directly.

### Cross-origin tracing

`traceparent` is not a CORS-safelisted header and can trigger OPTIONS preflight on application requests. `init({ endpoint, publicKey, traceOrigins })` propagates to same-origin by default and only listed cross-origin APIs. Their owners must allow the caller origin, method and `traceparent` plus existing headers; credentialed apps must configure credentials explicitly. No propagation for no-cors requests or unapproved destinations. Unsupported cross-origin redirects can break reliable propagation. A blocked preflight records a browser network failure; never retry a business request automatically without the header.

This differs from SDK delivery to `/api/ingest`, which uses JSON in `text/plain` without trace headers to avoid a preflight. Test both same-origin and cross-origin application APIs in a real browser, including denied preflight and an unapproved destination receiving no added header. See [W3C security/cross-origin risks](https://www.w3.org/TR/trace-context/#security-considerations) and [HTTP status conventions](https://opentelemetry.io/docs/specs/semconv/http/http-spans/#status).

## 5. Data model

| Model | Purpose |
|---|---|
| `User` | Dashboard user; password stored only as a bcrypt hash; `emailVerifiedAt` set once they prove they own the address |
| `EmailToken` | One emailed link (confirm email, 24 h; reset password, 1 h): only the SHA-256 of its token, deleted when used |
| `Project` | One monitored app; owns a public key, a hashed secret key, an optional hashed read token (`readTokenHash`, Task 12), allowed origins and an optional GitHub `repoUrl` |
| `Span` | One recorded operation; primary key `(projectId, id)` so re-sent batches are ignored; stores server-derived `ingestSource` (`browser-public` or `server-secret`) |

Traces are derived, never stored. The trace list (`listTraces`) computes each trace's root name (earliest span), start time, duration, span count and failed flag with `GROUP BY "traceId"`, newest first, 50 per page; the `(projectId, startTime)` index serves it. Loading one trace (`getTraceSpans`) uses the `(projectId, traceId)` index. Both always filter by `projectId`, so one project's spans never appear in another's list.

## 6. Security model

- **Two keys per project.** The public key (`pk_…`) is visible and permits browser spans only, with an exact allowed Origin header (missing/`null` rejected). CORS/Origin constrain browsers, not attacker authentication: a non-browser caller can forge Origin and trace IDs. Browser spans are untrusted claims. The secret key (`sk_…`) stays server-side, is shown once and stored as SHA-256. Server provenance means key possession, not verified truth.
- **Read tokens for agents (Task 12).** A third credential, `rt_…`, lets an AI agent's MCP server *read* one project's traces through `/api/v1/traces` and `/api/v1/traces/:traceId/context`. It can never write and never reaches another project: the project comes from the token lookup, not the URL. Stored as SHA-256, shown once, replaced (old one dead immediately) or turned off ("Turn off agent access" clears it) from the settings page. Accepted only as exactly `Authorization: Bearer rt_<32 hex>`, never in a URL, so it doesn't end up in logs or browser history. Requests are limited to 60/min per project, counted separately from ingest. Another project's real trace id gets the same 404 as a made-up one.

| Credential | Who holds it | Can do |
|---|---|---|
| `pk_` public key | Browser code (visible to anyone) | Send `browser` spans from an allowed Origin |
| `sk_` secret key | The instrumented app's server | Send any spans, to `/api/ingest` or (as `x-devlens-key`) to `/api/otlp/v1/traces` |
| `rt_` read token | The developer's AI agent (MCP server) | Read this project's traces and their AI context |

- **Provenance and correlation.** Ingest derives `ingestSource` from the verified key and rejects client-supplied provenance. The inspector and exports retain it. Correlation IDs/parent links never authorize reads or prove causality. First stored span ID wins; collisions cannot overwrite records but public telemetry can still pollute/collide with traces. This is an explicit MVP limitation.
- **Sanitization at the trust boundary.** Strict input schema, allowlisted diagnostic attributes, no raw bodies/query arguments or URL query strings; redact emails/bearer tokens, drop sensitive keys, truncate free text and reject unsafe source paths. Sanitize again on export. Redaction cannot guarantee removal of all PII: app owners must supply safe static names and messages, inspect representative exports and never submit secrets.
- **Limits and caveats.** 1 MiB per ingest request, 500 spans per batch, 600 attempted spans/minute/project including duplicates. Exact allowed-origin responses include `Vary: Origin`; no wildcard or credentialed ingest. The rate limit is a conservative demo default to validate with normal/concurrent workloads, not proven production capacity. Single-instance in-memory limits reset on restart and need expired-entry cleanup. Public-key spoofing, quota exhaustion and cumulative storage growth remain possible; wider deployment requires abuse controls, retention and key rotation beyond this MVP.
- **Ownership and AI context.** Every read checks `getOwnedProject`; export then loads exactly that project's trace and validates all selected IDs against it. Signed-out API requests get 401 JSON, another owner's/missing trace gets 404, invalid selections get 400. Only the server calls `buildContext(authorizedSpans, selectedIds, project.repoUrl)`; copy/download share this endpoint. Allowlist output fields and treat telemetry strings as data, never instructions for the receiving AI agent.
- **Bounded SDK overhead.** Errors in capture/export must not change application results; capture/delivery still consume CPU, memory and network. Both exporters cap retained spans (including in flight) at 500/1 MiB, discard newest overflow and oversized spans, send ≤100 spans/48 KiB at once, allow one in-flight request, abort at 2 s and retry at most once after 1 s for transient failure. Other 4xx discard; 429 also pauses delivery 60 s. Node wrappers never await export; pagehide sends one best-effort bounded batch. The plan's SDK delivery policy defines counters, timing and loss tests. Loss on exit/outage is expected; measure on/off demo overhead rather than claim zero overhead.
- **Safe links.** Only a validated `https://github.com/owner/repo`, full commit SHA and captured safe relative path/positive line form a link; omit invalid/missing evidence. Inspector and context use the same server helper. Browser-public source claims do not generate links. Links remain telemetry claims, not repository verification.
- **OpenTelemetry ingest is a second trust boundary.** `/api/otlp/v1/traces` accepts OTLP/HTTP as protobuf or JSON, only with the secret key (a public key gets 403, so it can't be used to bypass the browser-only rule), within the same 1 MiB and 600 spans/minute limits as `/api/ingest`. OTel records far more than DevLens needs, so `mapOtlpRequest` copies an allowlist and drops the rest: no SQL text, full URLs, headers or user attributes. Error messages keep their first line only, with quoted values hidden in SQL errors, because real drivers (SQLAlchemy, H2, MySQL) put the submitted values there. Every span then goes through `sanitizeSpan` like any other. Spans that can't be mapped without guessing are counted in OTLP's `partialSuccess`, not stored.
- **Dashboard accounts.** Email + password (bcrypt cost 12, identical answer and timing for unknown emails), or GitHub OAuth through a *verified* primary email only. Failed logins are limited per 15 minutes per email + IP pair (5), per IP (30) and per email from all IPs (50). The pair limit is what stops one attacker guessing, without letting them lock the real owner out: a limit per email alone would refuse even the owner's correct password after anyone's 5 failures. A password reset clears the email's counts. Sign-ups are limited to 30 per network, counting only attempts that pass the form's checks. The client address comes from `X-Real-IP`, set by Railway's edge (it replaces any copy the client sent), with `X-Forwarded-For` only as a fallback for local development, because a client can write its own first entry. `CF-Connecting-IP` and `True-Client-IP` aren't trusted: Railway passes a client's copies through unchanged. An IPv6 address counts as its /64 network, because one connection usually controls a whole /64 and could otherwise switch addresses to dodge the limits. Sessions are signed JWT cookies for 7 days, revocable: each carries the user's `sessionVersion`, checked on every request (cached within a page render; the proxy adds one more check, so about two small queries per protected page), so "Log out everywhere" ends them on every device. Password reset and email confirmation go through emailed links sent with Resend from `devlenshq.dev`:
  - only the SHA-256 of each link's token is stored, and a link works once (1 hour for reset, 24 hours to confirm);
  - links are built from `APP_URL`, never the request's `Host` header, so they can't be pointed at another site;
  - Forgot password answers the same for every address;
  - a reset ends every session;
  - sends are limited to 3 per address and 20 per IP per 15 minutes.

  Confirmation is soft (a banner, nothing blocked). It matters for GitHub login: joining an account whose email was never confirmed first removes its password and ends its sessions, so nobody can sign up with someone else's address and wait. Resend receives the recipient's address and the message.

  Known trade-offs, accepted for the MVP:
  - Sign-up says "Email already registered", so it reveals which addresses have accounts (login and Forgot password don't). Task 2's tests require that message; the 10-per-IP sign-up limit slows probing.
  - If someone signs up with another person's address and that person then clicks "Confirm" in the email, the account is verified while the squatter still knows its password. The email tells people to ignore it if they didn't sign up. Fixing this fully (e.g. ending sessions on confirm, or asking for the password before GitHub links) would change the flow for every legitimate user, so it is left for after the MVP.
- **Health checks reveal nothing.** `/api/health` returns only `{ ok, db }`, never error text or settings.
- **Public demo holds no real data.** `/` and `/demo` are the only public pages besides login/signup. `/demo` renders the explorer on `lib/demo-trace.ts`, a sample trace bundled with the app (made-up ids, no personal data, `file:line` pointing at the real demo-app lines). It touches no database (its header only reads the signed JWT session cookie to choose "Log in" or "Your projects") and runs the explorer in `demo` mode, which has no export, so no route serves trace data without auth. `proxy.ts` still matches only `/projects/:path*`; every protected page and route keeps its own session check.

## 6b. Deployment

| Piece | Where | Note |
|---|---|---|
| Dashboard, demo app | Two Railway services (long-running Node, Hobby plan) | Not serverless: spans are sent after the response, and a frozen function would drop them |
| PostgreSQL | Neon (databases `devlens` and `demo`) | Pooled URL for the app, direct URL for migrations |
| Uptime | UptimeRobot HTTP monitors on both `/api/health` (503 when the database is down) | Evidence of production quality; Railway's health check only runs during a deploy |
| CI | GitHub Actions | Typecheck, lint, unit and e2e tests on every push |

**Migrations run before each deploy.** Railway runs `prisma migrate deploy` as the pre-deploy command, after the build and before the new version starts, and deploys every push to `main`. A failing migration stops the deploy, so the old version keeps running on the old schema. But if the migration succeeds and the new version then fails its health check, the old code keeps running against the new schema. Two rules keep that safe:

- **Migrations are additive only:** add tables, columns (nullable or with a default) and indexes. To rename or drop something, first ship code that no longer uses it, then remove it in a later migration ("expand, then contract").
- **`main` only takes merges whose CI is green.** CI applies every migration to a fresh database and runs the e2e suite against it.

### Deployment checklist

Production lives at `https://devlenshq.dev` (dashboard) and `https://demo.devlenshq.dev` (demo app). The domain is registered and its DNS is managed in Cloudflare. Go through these in order; the first deploy takes about an hour, most of it waiting for DNS and certificates.

**1. Before anything goes live**
- [ ] `developer` is merged into `main`, and CI is green on `main`.
- [ ] Neon has the production databases `devlens` and `demo`. Note the pooled URL (host contains `-pooler`) and the direct URL for each.

**2. Create the services**
- [ ] In Railway, on the **Hobby** plan ($5 a month, including $5 of usage): New project → Deploy from GitHub repo → this repository. Add a second service from the same repository, so there are two. Name them `devlens-dashboard` and `devlens-demo`.
- [ ] Railway's GitHub app can read the repository: each service's Settings → Source shows the branch list. "Could not load branches" means the repository's **owner** must grant the Railway app access to it (GitHub → Settings → Applications → Railway → Repository access). Until then, pushes to `main` don't deploy. Never click **Eject**: it copies the repository, and Railway would deploy from the copy.
- [ ] Railway builds as soon as a repository is connected, before any settings exist. That first build fails with "No start command detected". Expected: fill in the settings and variables below, then deploy.
- [ ] In each service's **Settings**. Leave the root directory empty: the pnpm workspace builds from the repository root. Railway's builder (Railpack) runs `pnpm install` itself before the build command.

  | Setting | devlens-dashboard | devlens-demo |
  |---|---|---|
  | Branch | `main` | `main` |
  | Build command | `pnpm --filter dashboard build` | `pnpm --filter demo-app build` |
  | Pre-deploy command | `pnpm --filter dashboard exec prisma migrate deploy` | `pnpm --filter demo-app exec prisma migrate deploy` |
  | Start command | `pnpm --filter dashboard start` | `pnpm --filter demo-app exec next start` |
  | Healthcheck path | `/api/health` | `/api/health` |
  | Serverless | **off** | **off** |

  `next start` listens on the `PORT` Railway sets. Serverless (app sleeping) stays off so nobody meets a cold start.

  Settings and variable changes are **staged**: apply them with **Deploy** on the "staged changes" bar. **Redeploy** on an old deployment rebuilds it with that deployment's *old* settings, so a failed first build fails again the same way.
- [ ] Variables on **devlens-dashboard**:
  - `NODE_OPTIONS`: `--enable-source-maps`.
  - `DATABASE_URL`: the pooled URL, ending `?sslmode=verify-full&channel_binding=require`.
  - `DIRECT_URL`: the direct URL, ending `?sslmode=require&connect_timeout=15`. Neon's free tier can take more than 5 s to wake up.
  - `AUTH_SECRET`: a new random value (`openssl rand -base64 32`, run in your own terminal).
  - `AUTH_URL` and `APP_URL`: `https://devlenshq.dev`. Never the `up.railway.app` address: emailed links and the GitHub callback are built from these.
  - `RESEND_API_KEY`: a **production** key with Sending access only, restricted to `devlenshq.dev`. Don't reuse the local development key.
  - `EMAIL_FROM`: leave it unset; the default is `DevLens <noreply@devlenshq.dev>`. If you do set it, type it without quotes: Resend refuses a malformed sender with HTTP 400.
  - `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`: from a **production** GitHub OAuth app (step 5). Leave them unset to deploy without GitHub login.

  `SEED_PASSWORD` and `DEMO_ORIGIN` are **not** set here: only the seed reads them, and it runs from your own machine (step 4).
- [ ] Variables on **devlens-demo**: `NODE_OPTIONS=--enable-source-maps`, its own `DATABASE_URL` and `DIRECT_URL` (database `demo`), and `NEXT_PUBLIC_DEVLENS_ENDPOINT=https://devlenshq.dev/api/ingest`. The two keys come in step 4. Railway sets `RAILWAY_GIT_COMMIT_SHA` itself, which turns on GitHub source links.
- [ ] The first deploy log of each service shows `pnpm install`, then the build, then the migration ("No pending migrations" or the list applied).
- [ ] Each service gets a public address: Settings → Networking → **Generate Domain**. `https://<service>.up.railway.app/api/health` returns `{ "ok": true, "db": "up" }`.

**3. Domains and TLS**
- [ ] In each service's Settings → Networking, add the custom domain: `devlenshq.dev` on the dashboard and `demo.devlenshq.dev` on the demo. Railway shows the DNS records for each.
- [ ] In Cloudflare DNS, add exactly the records Railway shows:
  - `@` → the CNAME target Railway gives the dashboard (Cloudflare flattens a CNAME at the root);
  - `demo` → the demo's CNAME target;
  - any TXT verification record Railway lists;
  - optionally `www` → the dashboard, with a redirect rule to `devlenshq.dev`.

  Delete any other `A` or `AAAA` record on `@` and `demo`. Cloudflare may add new records **proxied** (orange cloud): switch each to DNS only.
- [ ] Every record is **DNS only** (grey cloud). Check: `curl -sI https://devlenshq.dev/api/health` shows `server: railway-…`, not `server: cloudflare`. This matters for security as well as TLS: with Cloudflare's proxy on, Railway would see Cloudflare's addresses, and the login limits would count everyone as a few clients. If the proxy is ever turned on, revisit `clientIp` (`lib/login-guard.ts`) and set Cloudflare's SSL/TLS mode to **Full (strict)**, never "Flexible".
- [ ] Wait until Railway shows both domains as verified with a certificate issued. Railway issues and renews free Let's Encrypt certificates itself.
- [ ] Nothing else to do for TLS:
  - `.dev` is on the browsers' HSTS preload list, so browsers only ever use HTTPS for it.
  - Auth.js marks its cookies `Secure` on HTTPS.
  - The database connections are TLS (`sslmode` above).
  - Resend's API and its delivery to inboxes are TLS.

**4. Seed the demo**
- [ ] Run the seed **from your own machine**, pointed at the production database. Pass the production values for this one command only, instead of saving them in `apps/dashboard/.env`. In PowerShell:

  ```powershell
  $env:DATABASE_URL="<Neon pooled URL, database devlens>"; $env:DIRECT_URL="<Neon direct URL, same database, ending ?sslmode=require&connect_timeout=15>"; $env:SEED_PASSWORD="<a password for demo@devlens.test>"; $env:DEMO_ORIGIN="https://demo.devlenshq.dev"
  pnpm --filter dashboard db:seed
  Remove-Item Env:DATABASE_URL, Env:DIRECT_URL, Env:SEED_PASSWORD, Env:DEMO_ORIGIN
  ```

  (In bash: `DATABASE_URL=… DIRECT_URL=… SEED_PASSWORD=… DEMO_ORIGIN=https://demo.devlenshq.dev pnpm --filter dashboard db:seed`. Single-quote the URLs: they contain `&` and `?`.) A warning about `sslmode=require` changing meaning in a future Postgres driver is harmless today. It prints the demo project's keys **once**. `DEMO_ORIGIN` must be the demo's real origin: the seed stops if it is set but empty, because a project with no allowed origins rejects every browser span.
- [ ] On **devlens-demo**, set `NEXT_PUBLIC_DEVLENS_KEY` (the `pk_…` key) and `DEVLENS_SECRET_KEY` (the `sk_…` key), then **redeploy**. `NEXT_PUBLIC_*` values are baked in at build time.

**5. GitHub login (optional)**
- [ ] Create a GitHub OAuth app just for production:
  - homepage `https://devlenshq.dev`;
  - callback URL `https://devlenshq.dev/api/auth/callback/github`.
- [ ] Keep the local app (callback on `localhost:3000`) separate.
- [ ] Put the production app's id and secret on the dashboard service, then redeploy.

**6. Email**
- [ ] Resend shows `devlenshq.dev` as **Verified**. In Cloudflare, the `send`, `rsend` and `resend._domainkey` records and `_dmarc` (`v=DMARC1; p=none;`) are present and DNS only.
- [ ] After a few weeks of clean sending, consider tightening DMARC to `p=quarantine`.

**7. Check it works**
- [ ] **The client address can't be faked.** The login, sign-up and email limits trust `X-Real-IP` from Railway's edge, so confirm Railway replaces whatever a client sends. This fails six logins for a made-up account, each with a *different* fake address in every address header:

  ```bash
  URL=https://devlenshq.dev; J=$(mktemp)
  for i in 1 2 3 4 5 6; do
    T=$(curl -s -c $J -b $J $URL/api/auth/csrf | sed -E 's/.*"csrfToken":"([^"]+)".*/\1/')
    curl -s -o /dev/null -w "$i %{redirect_url}\n" -c $J -b $J \
      -H "X-Real-IP: 198.51.100.$i" -H "X-Forwarded-For: 198.51.100.$i" -H "CF-Connecting-IP: 198.51.100.$i" \
      --data-urlencode "csrfToken=$T" --data-urlencode "email=ip-check@example.com" \
      --data-urlencode "password=not-the-password" $URL/api/auth/callback/credentials
  done; rm -f $J
  ```

  - **Pass:** line 6 ends in `code=rate_limited`. Railway replaced the fake addresses with your real one, so all six counted as one client (5 failures per email and network).
  - **Fail:** line 6 still ends in `code=credentials`. Each fake address counted as a new client, so anyone could dodge the limits. Fix `clientIp` (`lib/login-guard.ts`) before going live.
- [ ] **Different visitors stay different.** Straight after the script, on your phone with Wi-Fi **off** (mobile data, so a different network), log in as `ip-check@example.com` with any password.
  - **Pass:** "That email and password don't match an account". Your phone counted as a different client.
  - **Fail:** "Too many attempts for this account". Railway gave both of you the same address (for example its own CDN's), so one person's failures would lock others out. Raise it with Railway before going live.

  The account doesn't exist, and the counts clear themselves after 15 minutes.
- [ ] `https://devlenshq.dev/api/health` and `https://demo.devlenshq.dev/api/health` return `{ "ok": true, "db": "up" }`.
- [ ] Register on the demo twice with the same email, then open the failed trace in the dashboard: it shows `DemoUser.create` · P2002 · `registration.ts:14`.
- [ ] Sign up with a real address:
  - the confirmation email arrives from `noreply@devlenshq.dev`, and its link starts with `https://devlenshq.dev`;
  - Forgot password works the same way;
  - in Gmail, "Show original" shows SPF, DKIM and DMARC all PASS.
- [ ] Log in with GitHub, if configured.
- [ ] Add both `/api/health` URLs to the uptime monitor.
- [ ] **No cold starts:** both services show Serverless **off** in Settings, so they never sleep. The Hobby plan's $5 of included usage should cover two small, quiet services; check Usage after the first week.

### Publishing the SDKs and the MCP server

Outside apps install the SDKs from npm (`npm install @devlenshq/sdk-browser @devlenshq/sdk-node`); `@devlenshq/shared` comes with them. AI agents run the MCP server straight from npm (`npx -y @devlenshq/mcp`), so nobody needs a copy of this repository.

- **Two shapes of one package.** In the repo, each library's `exports` points at `src/index.ts`, so the dashboard, the demo app and the tests use the TypeScript source with no build step. On `pnpm pack`/`publish`, `publishConfig.exports` replaces it with `dist/index.js` + `dist/index.d.ts`, built by `tsc -p tsconfig.build.json` (run automatically by `prepack`). pnpm also rewrites `workspace:*` to the real version. The MCP server is a command, not a library: its package has a `bin` (`devlens-mcp` → `dist/index.js`, with a `#!/usr/bin/env node` line) instead of exports.
- **Imports name real `.ts` files** (`"./span.ts"`). Next's Turbopack resolves them, and the build's `rewriteRelativeImportExtensions` turns them into `./span.js`, which plain Node ESM needs. (`.js`-style imports compile too, but Turbopack can't map them back to `.ts` inside workspace packages.)
- **Proof it works outside the repo:** `pnpm check:packages` packs all four packages, installs the tarballs with npm into an empty project outside the repo, imports each library with plain Node, checks the tarballs ship types (or the server's entry) and no tests, and starts the MCP server the way an agent does: it completes the MCP handshake over stdin/stdout and must list all three tools, and without `DEVLENS_URL` it must exit 1 with a reason on stderr. A throwaway Next.js app built from the SDK tarballs recorded a linked browser → server → function trace against the dashboard.
- **Published** as `@devlenshq/*` (the `devlens` scope was taken), MIT licensed. The maintainer's npm account uses a security key, so publishing is done from an interactive terminal: pack with `pnpm pack` (which applies the rewrites above), then `npm publish <tarball> --access public --auth-type=web` for each and approve in the browser. Bump versions first; a published version can't be replaced.

## 7. Why these choices (likely viva questions)

| Question | Short answer |
|---|---|
| Why Next.js + TypeScript and not Laravel? | The whole team knows JS; one language for SDKs, API and UI; shared types between them. The rubric does not require PHP. |
| Why React Flow and not Mermaid? | Mermaid draws static diagrams. We need click-to-inspect, collapse/expand and multi-select to narrow a bug down — that is interactive UI. |
| Why not store traces as a table? | A trace is just spans with the same `traceId`; storing it twice risks inconsistency. |
| How does the trace list work without a Trace table? | One parameterized SQL query groups spans by `traceId`. "Failed only" and search are `HAVING` conditions on whole traces, not single spans; an index on `(projectId, startTime)` keeps it fast. |
| Can a user see another user's traces by changing the URL? | No. The page checks the session, then `getOwnedProject` (someone else's project is a 404), and every trace query filters by that `projectId`. |
| What if the browser's spans never arrive? | The server spans' parent is missing; the explorer shows them as an "orphan" root instead of failing. |
| Why not use the OpenTelemetry SDK in our own SDKs? | Its SDK is large; we only need the `traceparent` standard and four span kinds, so our SDKs stay small and easy to explain. Because we follow the same standard, the dashboard *also* accepts OpenTelemetry (`/api/otlp/v1/traces`), so backends in any language can send traces without our SDKs. |
| How do you prove usefulness? | Usability test: students diagnose the seeded bug with logs vs DevLens; we record time and correctness. |
| Why a graph *and* a timeline? | The graph shows *how* execution reached the failure; the timeline (waterfall, as in Grafana/Jaeger) shows *where the time went*. Both come from the same spans. |
| Why a monorepo with a shared package? | The SDKs and the dashboard must agree on one span format. `packages/shared` holds the zod schema, the `traceparent` helpers and the sanitizer once, so a change to the contract is one edit, checked by TypeScript everywhere it is used. |
| Why does the browser send spans as `text/plain`? | A `text/plain` POST is a CORS "simple request": no preflight round trip. The body is still JSON; the server parses it after the size check. |
| Why sanitize with an allowlist, and twice? | An allowlist can't leak a field nobody thought of; a blocklist can. The SDKs sanitize before sending, and the server sanitizes again at ingest (a modified client could skip the first) and again on export. |
| Why SHA-256 for keys but bcrypt for passwords? | A key is 128 random bits, so there is nothing to guess and a fast hash is enough. People choose weak passwords, so they need a deliberately slow hash (bcrypt, cost 12). |
| Why does the server build the AI export, not the browser? | One builder means one place that checks ownership, sanitizes again, validates the selection and decides which source links are trusted. Copy and Download call the same endpoint. |
| Why is the deepest error the "root cause"? | Errors bubble up (database → function → fetch → click), so the deepest failed span is closest to where the problem started. It is a place to start looking, not proof. |
| Why long-running Node on Railway, not serverless? | The SDK sends spans after the response. A serverless function can be frozen as soon as it responds, so those spans would be lost. Railway's services also don't sleep, so there are no cold starts. |
| Why does each app have its own database? | The demo app stands in for a customer's app. Separate databases (`devlens`, `demo`) keep DevLens's data and the monitored app's data apart, as they would be in real use. |
| Why JWT sessions with a `sessionVersion`? | A signed cookie needs no session table, but a plain JWT can't be revoked. Storing a version number on the user, and checking it on each request, makes "Log out everywhere" work. |
| Why take the client IP from `X-Real-IP`? | Railway's edge overwrites `X-Real-IP` with the address it saw, so a client can't fake it. A client can write its own `X-Forwarded-For` first entry and `CF-Connecting-IP`, so those would let an attacker dodge the login limits. |
| Why are migrations additive only? | Railway migrates before switching to the new version. If the new version then fails, the old code keeps running on the new schema, so a migration must never remove what old code still uses ("expand, then contract"). |

## 8. How DevLens compares to existing tools

| Tool | What it does | What we took from it | Why DevLens is still different |
|---|---|---|---|
| Google Code Wiki | AI-written wiki, diagrams and chat for a repo, updated on every merge | Every visual links back to the exact code; give AI curated context, not raw files | It explains what code *exists*; DevLens shows what *actually ran* and where it failed — measured, not generated |
| Uptime monitors (UptimeRobot, Uptime Kuma) | Ping a URL, alert when it is down, public status page | `/api/health` endpoints, watched by UptimeRobot in production | They only say "up or down", never *why* a request failed |
| PostHog | Product analytics, session replay, error tracking for the frontend | Browser-safe public key pattern (same idea as our `pk_`); error grouping as a future feature | Its focus is user behaviour in the browser; it does not follow a click through the server to the database query |
| Grafana (+ Tempo, Faro) | Dashboards; Tempo stores traces; Faro is a browser SDK that can link frontend to backend traces | The waterfall timeline view; using the W3C/OpenTelemetry trace standard | Closest competitor, but needs an observability stack to run and is built for ops teams. DevLens is one app, focused on the single failing path, and exports it for an AI agent |

# Architecture

How DevLens records a failure, stores it and shows it, and why it is built this way. For hosting, see [Deployment](deployment.md).

## Overview

```mermaid
flowchart LR
  subgraph app[Your app]
    browser[Browser<br/>sdk-browser]
    server[Server<br/>sdk-node or OpenTelemetry]
  end
  subgraph dashboard[DevLens dashboard]
    ingest[Ingest<br/>check, sanitize]
    db[(PostgreSQL)]
    explorer[Explorer]
    context[AI context]
  end
  agent[Coding agent]
  browser -- "request + traceparent" --> server
  browser -- "spans, public key" --> ingest
  server -- "spans, secret key" --> ingest
  ingest --> db
  db --> explorer
  db --> context
  context -- "copy, download or MCP" --> agent
```

A **span** is one timed operation: a click, a request, a function call or a query. Spans that share a `traceId` form a **trace**, and each span's `parentSpanId` turns that flat list into a tree.

DevLens shows only what was instrumented. It doesn't discover every function or query, and it doesn't analyse source code.

## How one failure travels

The demo app fails when the same email registers twice:

1. `track("Submit registration", …)` starts a root `browser` span and hands the action its own `fetch`.
2. That `fetch` records a child span and sends its id in the W3C `traceparent` header.
3. `withDevLens` reads the header, so its `http` span joins the browser's trace.
4. `span("RegistrationService.registerUser", …)` records a `function` span with the line that called it.
5. The wrapped Prisma client records `DemoUser.create`. PostgreSQL rejects the duplicate, so the `database` span is an error.
6. The route returns 409. Its `http` span stays `ok`, because the app answered on purpose. The browser's spans are errors, because the request failed.
7. Each SDK sends its spans after the work is done. Order doesn't matter: they are joined by id.
8. The explorer highlights the path from the root to the deepest error.

If the browser's spans never arrive, the server's first span has no parent to attach to. It is drawn as an orphan root instead of being dropped.

**Keeping context apart.** On the server, `AsyncLocalStorage` holds the current span for each request. Browsers have no equivalent, so `track` passes a `fetch` to each action. Overlapping requests or actions can't mix up their spans.

**Cross-origin APIs.** `traceparent` triggers a CORS preflight, so the browser SDK sends it only to the same origin and to the origins listed in `traceOrigins`. See the [browser SDK](../packages/sdk-browser/README.md#apis-on-another-origin).

**Delivery.** Both SDKs cap memory, batch size, time and retries, and never block the app. When a limit is hit, spans are lost, not requests.

## Data model

| Model | Holds |
|---|---|
| `User` | Email, bcrypt password hash (none for GitHub-only accounts) and `sessionVersion` |
| `EmailToken` | The hash of one emailed link, deleted when used |
| `Project` | The public key, hashes of the secret key and read token, allowed origins and repository |
| `Span` | One operation, keyed by `(projectId, id)`, so a batch sent twice is stored once |

There is no trace table. The list groups spans by `traceId` in one SQL query, so a trace can't disagree with its spans.

## Security model

### Credentials

| Credential | Held by | Can do |
|---|---|---|
| `pk_…` public key | Browser code, visible to anyone | Send `browser` spans from an allowed origin |
| `sk_…` secret key | The app's server | Send any span |
| `rt_…` read token | A coding agent | Read one project's traces |

The secret key and read token are shown once and stored only as SHA-256 hashes. The project always comes from the credential, never from the request.

### What is trusted

- **Browser spans are claims.** Anyone can copy a public key, and an `Origin` header can be forged outside a browser. Each span therefore records which key sent it, and only spans sent with the secret key get links to source code.
- **Ids are not permissions.** Every read checks who owns the project. Someone else's trace gives the same 404 as one that doesn't exist.
- **Telemetry is untrusted text.** The dashboard never renders it as markup. In the Markdown prompt it stays inside code fences, and the prompt tells the agent to treat it as evidence, not instructions. This lowers the risk of prompt injection but can't remove it.

### What is stored

Attributes are an allowlist: method, path, status, model, operation and commit. Request bodies, query arguments and query strings are never stored. Emails, bearer tokens and `secret=value` pairs are redacted from names and messages.

Spans are sanitized in the SDK, at ingest and again on export. Redaction is best effort, so keep personal data out of span names.

OpenTelemetry records far more than DevLens needs, so its spans go through a separate allowlist first. SQL text, full URLs and headers are dropped.

### Limits

| Limit | Value |
|---|---|
| Ingest request | 1 MiB, 500 spans (600 for OpenTelemetry) |
| Ingest rate | 600 spans per minute per project |
| Agent API | 60 requests per minute per project |
| Failed logins, per 15 minutes | 5 per email and network, 30 per network, 50 per email |
| Sign-ups, per 15 minutes | 30 per network |
| Account emails, per 15 minutes | 3 per address, 20 per IP |

### Accounts

- Passwords are hashed with bcrypt. Login gives the same answer, in the same time, for an unknown email and a wrong password.
- Sessions are signed cookies carrying a `sessionVersion`. Raising the version logs the user out everywhere.
- GitHub login accepts only a verified primary email. If the matching account never confirmed its address, its password is removed, so nobody can claim an address before its owner does.
- Emailed links work once. Reset links last 1 hour and confirmation links 24 hours.

### Known gaps

- Limits are kept in memory, so they assume one server instance and reset when it restarts.
- Spans are kept forever: there is no retention policy yet.
- Someone with a public key can send false browser spans or use up the project's quota.
- Sign-up reveals whether an email already has an account.
- If you confirm an account that a stranger created with your address, they still know its password. Resetting the password locks them out.

## Design decisions

| Decision | Why |
|---|---|
| Own SDKs, with the OpenTelemetry format accepted too | The SDKs need only `traceparent` and four span kinds, so they stay small. Accepting OpenTelemetry covers every other language |
| React Flow, not Mermaid | The graph has to be clicked, collapsed and selected from |
| A graph and a timeline | The graph shows how execution reached the failure; the timeline shows where the time went |
| The deepest error is the root cause | Errors bubble up, so the deepest one is closest to where the problem started. It is a starting point, not proof |
| Browser spans are sent as `text/plain` | It avoids a CORS preflight on every delivery |
| The server builds the AI export | Ownership, sanitizing and link rules are enforced in one place |
| SHA-256 for keys, bcrypt for passwords | Keys are 128 random bits, so there is nothing to guess. Passwords need a slow hash |
| Long-running Node, not serverless | Spans are sent after the response, when a serverless function may already be frozen |
| Client IP from `X-Real-IP` | Railway's edge overwrites it. Clients can forge the other address headers |

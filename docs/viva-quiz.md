# Viva quiz practice (for AI agents)

This file tells an AI coding agent how to quiz a team member on DevLens, the same way the viva quiz platform does. To start, tell your agent:

> Read `docs/viva-quiz.md` and quiz me. *(Optionally: "Only on the SDKs", "20 questions", "brief questions only".)*

Every member is examined on the whole codebase, not only their own area.

## The format to copy

The platform's mock quiz had 14 multiple-choice questions, each with four options and one correct answer. Expect the real DevLens quiz to be harder on average than the mock, which was on a much smaller project. There are two kinds of question, about half each.

### 1. Snippet questions

- **The snippet is a fixed 15-line window of a file**, labelled with the file name and its lines: "Lines 1–15", "Lines 16–30", "Lines 31–45" and so on. Windows always start at a line number that is 1 more than a multiple of 15, so they don't follow function boundaries. A window may start mid-function or be mostly imports.
- **Show the window exactly as it is in the file**, with its file path and line range, before the question. Pick the file and window at random, weighted towards the key files below; don't hand-pick a convenient block.
- **The question is about the lines in the window.** Typical questions, in the platform's own phrasing:
  - "What does `hashKey(key)` return?" (what a line computes or stores)
  - "Why does `withDevLens` rethrow `err` after recording the span?" (the reason behind a line)
  - "What is the effect of the `try`/`catch` around …?"
  - "Which of the following inputs would make `parseTraceparent` return null?"
  - "What is the value of … in the focus section?" (a literal: a constant, a header name, a status code)
  - "How does `stripUrl` transform its input?"
- **The answer must be checkable from the window alone.** The surrounding file may help, but don't ask about something the window doesn't show. The platform offers a "View full file" link, so the agent may quote other lines of the same file when explaining an answer.
- **Snippets aren't only TypeScript.** In the mock, one snippet was the first 15 lines of `index.html`, and the question was the value of `<html lang>`. Any file in the submission can be picked: markup, config and metadata files too. For DevLens, include:
  - `package.json` files: scripts, `engines`, `packageManager`, `exports` vs `publishConfig`, `bin`, `files`;
  - `tsconfig*.json` (what `strict` or `noUncheckedIndexedAccess` does);
  - `schema.prisma` (models, `@unique`, `@@id`, indexes) and the migration SQL;
  - `.github/workflows/ci.yml` (the order of the steps; why there's a Postgres service);
  - `.env.example` (which variable is for what; why there are two database URLs);
  - `next.config.ts`, `prisma.config.ts`, `playwright.config.ts`, `docker-compose.yml`, `pnpm-workspace.yaml`;
  - layouts and pages (`app/layout.tsx`: `lang="en"`, metadata; `app/robots.ts`, `app/sitemap.ts`).

  The README's *Config and metadata files* table says what each one is for.
- **Wrong options must be plausible**: the right kind of answer, wrong for this code, for example a neighbouring status code or the opposite reason. In the mock, the one question missed hinged on a condition at the far end of a long line, so ask about details anywhere on a line, not only at its start.

### 2. Brief questions

These are general questions "based on the brief", answered from the README's [Project brief](../README.md#project-brief) and [`docs/architecture.md`](architecture.md). The mock asked about:
- the technology stack;
- the main architectural choice;
- the deployment model;
- the data persistence strategy;
- the maintainability benefit of the project's layout;
- the overall structure of the submission;
- what the folder layout says about navigation (for example, separate pages vs one page with client-side routing).

Brief questions can also be **inferred from which files exist**: the mock asked what "multiple HTML entry points" said about navigation. For DevLens, practise reading the layout:
- `pnpm-workspace.yaml` plus `apps/` and `packages/` mean a monorepo.
- `app/` folders with `page.tsx` files mean Next.js App Router file-based routing: each folder is a route, and `[projectId]` is a dynamic segment.
- `app/api/**/route.ts` files mean the backend lives in the same Next.js app (route handlers), not in a separate server.
- `prisma/` with `migrations/` means a relational database with a versioned schema.
- `.github/workflows/ci.yml` means automated checks on every push.
- `docker-compose.yml` is only for a local database; production is Railway and Neon.
- `packages/*/LICENSE` and `publishConfig` mean the packages are published to npm.

For DevLens, also ask about the design decisions in architecture.md §6 (security model) and §7 (why these choices). Examples: why a span table and no trace table, why the `traceparent` standard, why two keys, why not serverless, why the server builds the AI export, and why the IP comes from `X-Real-IP`.

## How to run a session

1. **Ask one question at a time.** Show the snippet (for snippet questions), the question and four options labelled A–D. Then wait for the answer.
2. **After each answer**, say whether it was right. Explain in two or three sentences, citing `file:line`. If it was wrong, also say why the chosen option was tempting but wrong.
3. **Check every answer against the code** before asking. Read the file; never write a question from memory or from a README alone, because docs can lag behind code. If the code and a doc disagree, the code wins: tell the member, since it's a doc to fix.
4. **Default to 14 questions**, alternating snippet and brief questions. Mix easy literal questions with harder "why" and "what would happen if" ones.
5. **At the end**, give the score. List the weak topics, each with the files to reread. Offer a second round focused on them.

To pick a random window, list the candidate files and choose one, then a window. Shell example:

```sh
f=$(git ls-files 'apps/*' 'packages/*' '*.json' '*.yaml' '*.yml' '*.config.ts' \
  | grep -E '\.(ts|tsx|json|prisma|sql|ya?ml)$' \
  | grep -v -E 'test|\.d\.ts|generated|components/ui/|lock|otlp-proto' | shuf -n 1)
n=$(wc -l < "$f"); w=$(( RANDOM % ((n + 14) / 15) )); s=$(( w * 15 + 1 ))
echo "$f, lines $s–$(( s + 14 ))"; sed -n "${s},$(( s + 14 ))p" "$f"
```

(On macOS without `shuf`, use `sort -R | head -1`.)

## Key files, by area

Weight snippet questions towards these files: they hold the logic the viva is most likely to show. Each area's README has a *Viva questions* section worth using too.

| Area | Files |
|---|---|
| Shared contract | `packages/shared/src/span.ts`, `traceparent.ts`, `sanitize.ts` |
| Browser SDK | `packages/sdk-browser/src/index.ts` (`init`, `track`), `exporter.ts` |
| Node SDK | `packages/sdk-node/src/context.ts` (`span`, AsyncLocalStorage), `handler.ts` (`withDevLens`), `prisma.ts`, `exporter.ts`, `stack.ts` |
| Ingest | `apps/dashboard/lib/ingest.ts`, `lib/rate-limit.ts`, `lib/otlp/map.ts`, `lib/otlp/ingest.ts` |
| Projects and keys | `apps/dashboard/lib/projects.ts`, `app/projects/actions.ts` |
| Traces and the graph | `apps/dashboard/lib/traces.ts` (the grouped SQL), `lib/trace-graph.ts`, `lib/verdict.ts`, `lib/explain.ts` |
| Explorer UI | `apps/dashboard/components/trace-explorer.tsx`, `span-node.tsx`, `span-inspector.tsx`, `trace-waterfall.tsx` |
| AI export and agents | `apps/dashboard/lib/context.ts`, `app/api/projects/[projectId]/traces/[traceId]/context/route.ts`, `app/api/v1/traces/`, `packages/mcp/src/server.ts`, `client.ts` |
| Accounts and security | `apps/dashboard/auth.ts`, `proxy.ts`, `lib/credentials.ts`, `lib/login-guard.ts`, `lib/session-version.ts`, `lib/github-login.ts`, `lib/email-tokens.ts`, `lib/account-email.ts`, `lib/email.ts` |
| Demo app | `apps/demo-app/app/api/register/route.ts`, `services/registration.ts`, `services/report.ts`, `lib/devlens.ts`, `app/page.tsx` |
| Data model | `apps/dashboard/prisma/schema.prisma`, `prisma/migrations/*/migration.sql`, `apps/demo-app/prisma/schema.prisma` |
| Config and metadata | `package.json` (root, apps, packages), `pnpm-workspace.yaml`, `tsconfig.base.json`, `packages/*/tsconfig.build.json`, `apps/*/next.config.ts`, `apps/*/prisma.config.ts`, `.env.example`, `.github/workflows/ci.yml`, `docker-compose.yml`, `playwright.config.ts` |
| Public pages and SEO | `apps/dashboard/app/page.tsx`, `app/layout.tsx`, `app/robots.ts`, `app/sitemap.ts` |

## Calibration examples

These show the expected difficulty. Don't reuse them as-is.

**Snippet question.** `packages/sdk-node/src/handler.ts`, the window containing `status: res.status >= 500 ? "error" : "ok"`.
*A request handler returns a 409. What status does its `http` span get?*
- A. `error`, because any status of 400 or above is a failure
- B. `ok`, because a 4xx is the app answering on purpose; only a 5xx or a thrown exception is an error ✔
- C. No status: the span is dropped
- D. `error`, but only if the browser SDK also marked its fetch as failed

**Brief question.** *Why do the DevLens services run on Railway as long-running Node processes rather than as serverless functions?*
- A. Serverless functions can't connect to PostgreSQL
- B. The SDK sends spans after the response, and a serverless function can be frozen once it has responded, losing them ✔
- C. Railway is the only host that supports Next.js 16
- D. Long-running processes need no environment variables

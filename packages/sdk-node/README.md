# @devlenshq/sdk-node

Records requests, service functions and Prisma queries, and links them to the browser action that caused them in [DevLens](https://devlenshq.dev).

It needs the Node runtime, not Edge. For other languages, [send OpenTelemetry traces](https://devlenshq.dev/docs/other-languages) instead.

## Install

```sh
npm install @devlenshq/sdk-node
```

## Set up

```ts
// lib/devlens.ts: import this once from server code
import { configure } from "@devlenshq/sdk-node";

configure({
  endpoint: process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT!, // https://devlenshq.dev/api/ingest
  secretKey: process.env.DEVLENS_SECRET_KEY!, // sk_…, server only
  repoRoot: process.cwd(), // the repository root, so source paths are relative to it
  commitSha: process.env.RAILWAY_GIT_COMMIT_SHA, // optional, enables links to GitHub
});
```

```ts
// lib/db.ts
import { instrumentPrisma } from "@devlenshq/sdk-node";

export const prisma = instrumentPrisma(new PrismaClient({ adapter }));
```

```ts
// app/api/register/route.ts
import "@/lib/devlens";
import { span, withDevLens } from "@devlenshq/sdk-node";

export const POST = withDevLens("POST /api/register", async (req) => {
  const input = await req.json();
  await span("RegistrationService.registerUser", () => registerUser(input));
  return new Response(null, { status: 201 });
});
```

Start Node with `NODE_OPTIONS=--enable-source-maps`. Without it, Next.js source locations point at compiled files.

Names are stored, so keep them fixed: `"POST /api/register"`, not `` `Register ${email}` ``.

## What it records

| Wrapper | Records | Counts as a failure |
|---|---|---|
| `withDevLens` | Method, path and status | A 5xx response or a thrown error. A 4xx is a deliberate answer |
| `span` | The line that called it | A thrown error, even if you catch it later |
| `instrumentPrisma` | Model and operation, never the arguments | A failed query, with the line that ran it |

Errors are always rethrown unchanged. Prisma messages can contain user data, so only the error code and the final line are kept.

If the source line can't be found, it is left out, never guessed.

## Delivery

Spans are sent after the response, in small batches. The SDK holds at most 500 spans or 1 MiB, gives up on a request after 2 seconds, retries once, and pauses for a minute when rate limited. If DevLens is down, you lose spans and nothing else.

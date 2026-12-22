# @devlenshq/sdk-browser

Records user actions and the requests they make, and links them to your server's spans in [DevLens](https://devlenshq.dev).

## Install

```sh
npm install @devlenshq/sdk-browser
```

## Set up

Call `init` once, when the app loads:

```tsx
// app/devlens-init.tsx
"use client";
import { useEffect } from "react";
import { init } from "@devlenshq/sdk-browser";

export function DevLensInit() {
  useEffect(() => {
    init({
      endpoint: process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT!, // https://devlenshq.dev/api/ingest
      publicKey: process.env.NEXT_PUBLIC_DEVLENS_KEY!, // pk_…, safe to ship
    });
  }, []);
  return null;
}
```

Then wrap an action in `track`, and use the `fetch` it gives you:

```ts
import { track } from "@devlenshq/sdk-browser";

const res = await track("Submit registration", (fetch) =>
  fetch("/api/register", { method: "POST", body }),
);
```

`track` returns what your function returns and throws what it throws. The global `fetch` isn't traced.

Names are stored, so keep them fixed: `"Submit registration"`, not `` `Register ${email}` ``.

## What it records

- The action, and each request's method, path and status. Never bodies, headers or query strings.
- A 4xx or 5xx response, or a network failure, marks the request and its action as failed.
- Uncaught errors and unhandled rejections, as traces of their own.

## APIs on another origin

The `traceparent` header links a request to your server's spans. It is sent to your own origin only, unless you list others:

```ts
init({ endpoint, publicKey, traceOrigins: ["https://api.example.com"] });
```

That API must allow `traceparent` in `Access-Control-Allow-Headers`. If it doesn't, the browser blocks the request.

## Delivery

Spans are sent in the background, in small batches. The SDK holds at most 500 spans or 1 MiB, gives up on a request after 2 seconds, retries once, and pauses for a minute when rate limited. If DevLens is down, you lose spans and nothing else. Closing a tab can also lose the last few.

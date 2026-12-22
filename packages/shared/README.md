# @devlenshq/shared

The span format shared by the [DevLens](https://devlenshq.dev) SDKs and dashboard. The SDKs install it for you, so you don't need to add it yourself.

- **`span.ts`**: the `Span` type and the zod schemas that check it. The schemas are strict, so a client can't send its own `ingestSource`.
- **`traceparent.ts`**: creates ids, and reads and writes the W3C `traceparent` header.
- **`sanitize.ts`**: `sanitizeSpan` keeps only allowlisted attributes, redacts emails and tokens, and drops unsafe source paths.

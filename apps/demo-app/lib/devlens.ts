// Server-side DevLens setup. Every API route imports this file first, so the Node SDK is
// configured once per server process before any request is wrapped.
import path from "node:path";
import { configure } from "@devlenshq/sdk-node";

const endpoint = process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT;
const secretKey = process.env.DEVLENS_SECRET_KEY; // sk_…: server only, never NEXT_PUBLIC_

// Telemetry must never break the app: without keys the wrappers still run the app's code,
// they just record nothing.
if (endpoint && secretKey) {
  configure({
    endpoint,
    secretKey,
    // `next dev`/`next start` run in apps/demo-app, so ../.. is the repo root. Source paths
    // then look like "apps/demo-app/services/registration.ts", matching the GitHub repo.
    repoRoot: path.resolve(process.cwd(), "../.."),
    // Railway sets this on deploy; locally it is unset, so no GitHub source links are made.
    commitSha: process.env.RAILWAY_GIT_COMMIT_SHA || undefined,
  });
} else {
  console.warn(
    "DevLens: NEXT_PUBLIC_DEVLENS_ENDPOINT or DEVLENS_SECRET_KEY is not set; server spans are off.",
  );
}

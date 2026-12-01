import { headers } from "next/headers";

/**
 * The address the current page is being viewed on, e.g. "https://devlens.onrender.com", for
 * setup snippets that should be copy-paste ready. Render (and most proxies) pass the original
 * protocol in `x-forwarded-proto`; locally there is none, so http.
 */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  return `${h.get("x-forwarded-proto")?.split(",")[0] ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
}

import { headers } from "next/headers";

/**
 * The address the page is being viewed on, for setup snippets. Proxies pass the protocol in
 * `x-forwarded-proto`; locally there is none.
 */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  return `${h.get("x-forwarded-proto")?.split(",")[0] ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
}

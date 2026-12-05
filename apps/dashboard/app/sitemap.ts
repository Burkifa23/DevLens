import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/email";
import { DOCS } from "@/lib/docs-nav";

/**
 * /sitemap.xml: every public page, as full URLs on `APP_URL`. Adding a docs page adds it here too.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/demo", ...DOCS.map((d) => d.href)].map((path) => ({ url: appUrl(path) }));
}

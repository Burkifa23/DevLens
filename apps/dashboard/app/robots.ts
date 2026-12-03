import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/email";

/**
 * /robots.txt: search engines may read the public pages (landing, demo, docs) but not the
 * signed-in pages or the API, which have nothing useful for search and only cost crawl requests.
 * The login and sign-up pages stay crawlable but ask not to be indexed ((auth)/layout.tsx).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/projects", "/account"] },
    sitemap: appUrl("/sitemap.xml"),
  };
}

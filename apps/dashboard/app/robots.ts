import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/email";

/** /robots.txt: public pages only. Login and sign-up stay crawlable, but ask not to be indexed. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/projects", "/account"] },
    sitemap: appUrl("/sitemap.xml"),
  };
}

import { afterEach, expect, test, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { DOCS, docMetadata } from "@/lib/docs-nav";

afterEach(() => vi.unstubAllEnvs());

test("robots.txt lets search engines read the public pages, not the private ones or the API", () => {
  vi.stubEnv("APP_URL", "https://devlenshq.dev");
  const r = robots();
  const rules = Array.isArray(r.rules) ? r.rules[0] : r.rules;
  expect(rules.userAgent).toBe("*");
  expect(rules.allow).toBe("/");
  expect(rules.disallow).toEqual(expect.arrayContaining(["/api/", "/projects", "/account"]));
  expect(r.sitemap).toBe("https://devlenshq.dev/sitemap.xml");
});

test("the sitemap lists the landing page, the demo and every docs page, as full URLs on APP_URL", () => {
  vi.stubEnv("APP_URL", "https://devlenshq.dev");
  const urls = sitemap().map((entry) => entry.url);
  expect(urls).toEqual([
    "https://devlenshq.dev/",
    "https://devlenshq.dev/demo",
    ...DOCS.map((d) => `https://devlenshq.dev${d.href}`),
  ]);
});

test("each docs page's search title and description come from the docs list, with its own canonical URL", () => {
  for (const doc of DOCS) {
    const meta = docMetadata(doc.href);
    expect(meta.description).toBe(doc.summary);
    expect(meta.alternates?.canonical).toBe(doc.href);
    expect(meta.title).toBe(doc.href === "/docs" ? "Docs" : `${doc.title} · Docs`);
  }
  expect(() => docMetadata("/docs/nope")).toThrow();
});

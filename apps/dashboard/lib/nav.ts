/**
 * Whether a header link to `href` is the current section for `pathname`: its own page and every
 * page under it ("/docs" for "/docs/quickstart"), but not a page that only shares a prefix
 * ("/docsearch"). The home link "/" matches only the home page.
 */
export function isCurrent(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Whether `href` is the current section: its own page or any page under it. "/" matches only the
 * home page.
 */
export function isCurrent(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { DOCS } from "@/lib/docs-nav";
import { cn } from "cn";

/**
 * The docs sidebar: every page in reading order, the current one marked (`aria-current`).
 * On phones it becomes a row of links that scrolls sideways above the page, so it never pushes
 * the content below the fold; the current page is scrolled into view in that row.
 */
export function DocsNav() {
  const pathname = usePathname();
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = row.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    // The sidebar (md and up) doesn't scroll.
    if (!nav || !current || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav
      ref={row}
      aria-label="Documentation"
      className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:overflow-visible md:px-0"
    >
      <ul className="flex gap-1 text-sm md:sticky md:top-6 md:grid md:gap-0.5">
        {DOCS.map((doc) => {
          const current = pathname === doc.href;
          return (
            <li key={doc.href} className="shrink-0">
              <Link
                href={doc.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "block rounded-md px-3 py-1.5 no-underline",
                  current
                    ? "bg-muted font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {doc.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

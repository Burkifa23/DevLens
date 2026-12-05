"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { isCurrent } from "@/lib/nav";
import { cn } from "cn";

/**
 * A header link that marks itself when you are in its section: `aria-current="page"` (so screen
 * readers say "current page") plus a filled background, the same treatment the docs sidebar
 * gives the open page. Client-side only because it needs the current path.
 */
export function NavLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  const current = isCurrent(usePathname(), href);
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(className, current && "bg-muted text-foreground")}
    >
      {children}
    </Link>
  );
}

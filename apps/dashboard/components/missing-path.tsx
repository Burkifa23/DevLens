"use client";

import { usePathname } from "next/navigation";

/**
 * The 404 page's verdict, in the same form as a failed trace's ("Broke at DemoUser.create ·
 * P2002 · …"): here it is the address that broke. Client-side only because the not-found page
 * doesn't receive the URL; it shows the visitor's own address back, nothing more.
 */
export function MissingPath() {
  const path = usePathname();
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      <span className="text-status-error">Broke at</span>
      <strong className="min-w-0 font-mono font-semibold [overflow-wrap:anywhere]">{path}</strong>
      <span className="rounded-md bg-status-error/15 px-1.5 py-0.5 font-mono text-xs text-status-error">
        404
      </span>
      <span className="text-muted-foreground">no page, project or trace at this address</span>
    </p>
  );
}

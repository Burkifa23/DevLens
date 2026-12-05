"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { LIVE_INTERVAL_MS, shouldPoll } from "@/lib/live";
import { cn } from "cn";

/** Subscribes to tab visibility changes, for useSyncExternalStore. */
function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/**
 * The trace list's "Live updates" toggle (Task 14). While on, it re-runs the server page every
 * {@link LIVE_INTERVAL_MS} with `router.refresh()`: the same query and filters as the URL, new
 * rows merged in by React without losing scroll position or the search box's contents.
 *
 * Polls only when `shouldPoll` says so: tab visible, first page, not paused. A hidden tab sends
 * nothing, so the database can sleep when nobody's looking. On "Older" pages the toggle isn't
 * shown.
 */
export function LiveRefresh({ firstPage }: { firstPage: boolean }) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  // The server render assumes visible; the browser value takes over after hydration.
  const visible = useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === "visible",
    () => true,
  );
  const polling = shouldPoll({ visible, firstPage, paused });

  useEffect(() => {
    if (!polling) return;
    router.refresh(); // catch up at once when the tab comes back or live is switched on
    const timer = setInterval(() => router.refresh(), LIVE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [polling, router]);

  if (!firstPage) return null;
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={!paused}
      onClick={() => setPaused((p) => !p)}
    >
      <span
        aria-hidden
        className={cn("size-2 rounded-full", paused ? "bg-muted-foreground" : "bg-status-ok")}
      />
      {/* The state is in the words too, not only in the dot. */}
      {paused ? "Live updates paused" : "Live updates on"}
    </Button>
  );
}

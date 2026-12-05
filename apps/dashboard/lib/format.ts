/**
 * The one way the dashboard writes dates, so the trace list, the inspector and the projects
 * page all agree: "1 Dec 2026" and "1 Dec 2026, 04:54:51 UTC". Always UTC and with a spelled-out
 * month, because "01/12/2026" means a different day in different countries, and traces from a
 * browser and a server should line up regardless of the viewer's time zone.
 */
const toDate = (value: Date | string) => (typeof value === "string" ? new Date(value) : value);

/** A calendar date, e.g. "1 Dec 2026" (UTC). */
export function formatDate(value: Date | string): string {
  return toDate(value).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** A date and time to the second, e.g. "1 Dec 2026, 04:54:51 UTC". */
export function formatTime(value: Date | string): string {
  const d = toDate(value);
  const time = d.toLocaleTimeString("en-GB", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${formatDate(d)}, ${time} UTC`;
}

/**
 * How long ago, for scanning lists: "just now", "5 min ago", "3 h ago", "yesterday", "3 days
 * ago", then the date. Pair it with `formatTime` in a `title`, so the exact UTC time is a hover
 * away. A clock slightly ahead (browser vs server) still reads "just now".
 */
export function formatRelative(value: Date | string, now: Date = new Date()): string {
  const seconds = (now.getTime() - toDate(value).getTime()) / 1000;
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 2 * 86_400) return "yesterday";
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)} days ago`;
  return formatDate(value);
}

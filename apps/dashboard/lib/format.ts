/**
 * Dates as "1 Dec 2026, 04:54:51 UTC". Always UTC with a spelled-out month, because "01/12/2026"
 * means different days in different countries.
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

/** How long ago, such as "5 min ago". Pair it with `formatTime` in a `title` for the exact time. */
export function formatRelative(value: Date | string, now: Date = new Date()): string {
  const seconds = (now.getTime() - toDate(value).getTime()) / 1000;
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 2 * 86_400) return "yesterday";
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)} days ago`;
  return formatDate(value);
}

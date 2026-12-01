/**
 * The one way the dashboard writes dates, so the trace list, the inspector and the projects
 * page all agree: "1 Dec 2026" and "1 Dec 2026, 04:54:51 UTC". Always UTC and with a spelled-out
 * month, because "01/12/2026" means a different day in different countries, and traces from a
 * browser and a server should line up regardless of the viewer's time zone.
 */
const toDate = (value: Date | string) => (typeof value === "string" ? new Date(value) : value);

/** A calendar date, e.g. "1 Dec 2026" (UTC). */
export function formatDate(value: Date | string): string {
  return toDate(value).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
}

/** A date and time to the second, e.g. "1 Dec 2026, 04:54:51 UTC". */
export function formatTime(value: Date | string): string {
  const d = toDate(value);
  const time = d.toLocaleTimeString("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return `${formatDate(d)}, ${time} UTC`;
}

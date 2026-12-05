import { expect, test } from "vitest";
import { formatDate, formatRelative, formatTime } from "@/lib/format";

test("dates read the same everywhere: day, short month, year, in UTC", () => {
  expect(formatDate(new Date("2026-12-01T23:30:00Z"))).toBe("1 Dec 2026");
  expect(formatTime("2026-12-01T04:54:51.100Z")).toBe("1 Dec 2026, 04:54:51 UTC");
  expect(formatTime(new Date("2026-12-01T04:54:51.100Z"))).toBe("1 Dec 2026, 04:54:51 UTC");
});

test("formatRelative says how long ago, then falls back to the date", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  expect(formatRelative(ago(20_000), now)).toBe("just now");
  expect(formatRelative(ago(5 * 60_000), now)).toBe("5 min ago");
  expect(formatRelative(ago(3 * 3_600_000), now)).toBe("3 h ago");
  expect(formatRelative(ago(26 * 3_600_000), now)).toBe("yesterday");
  expect(formatRelative(ago(3 * 86_400_000), now)).toBe("3 days ago");
  expect(formatRelative(ago(10 * 86_400_000), now)).toBe("21 Nov 2026");
  // A clock slightly ahead.
  expect(formatRelative(new Date(now.getTime() + 5_000), now)).toBe("just now");
});

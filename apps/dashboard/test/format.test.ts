import { expect, test } from "vitest";
import { formatDate, formatTime } from "@/lib/format";

test("dates read the same everywhere: day, short month, year, in UTC", () => {
  expect(formatDate(new Date("2026-12-01T23:30:00Z"))).toBe("1 Dec 2026");
  expect(formatTime("2026-12-01T04:54:51.100Z")).toBe("1 Dec 2026, 04:54:51 UTC");
  expect(formatTime(new Date("2026-12-01T04:54:51.100Z"))).toBe("1 Dec 2026, 04:54:51 UTC");
});

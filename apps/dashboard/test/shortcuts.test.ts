import { expect, test } from "vitest";
import { shortcutAction, shortcutInScope, timeTicks } from "@/lib/shortcuts";

const key = (k: string, extra: Partial<Parameters<typeof shortcutAction>[0]> = {}) =>
  shortcutAction({
    key: k,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    editable: false,
    ...extra,
  });

test("shortcutAction maps the explorer's single keys", () => {
  expect(key("j")).toBe("next");
  expect(key("k")).toBe("prev");
  expect(key("w")).toBe("walk");
  expect(key("c")).toBe("copy");
  expect(key("?")).toBe("help");
  expect(key("J")).toBe("next"); // Caps Lock on
  expect(key("x")).toBeNull();
});

test("shortcutAction stays out of the way of typing and browser shortcuts", () => {
  expect(key("c", { metaKey: true })).toBeNull(); // Cmd+C is the browser's copy
  expect(key("j", { ctrlKey: true })).toBeNull();
  expect(key("w", { altKey: true })).toBeNull();
  expect(key("j", { editable: true })).toBeNull(); // typing in a field
});

test("timeTicks picks round steps that cover the whole trace", () => {
  expect(timeTicks(121)).toEqual([0, 50, 100]);
  expect(timeTicks(1000)).toEqual([0, 200, 400, 600, 800, 1000]);
  expect(timeTicks(2)).toEqual([0, 1, 2]);
  expect(timeTicks(0)).toEqual([0]);
  for (const total of [7, 95, 333, 4321, 98765]) {
    const ticks = timeTicks(total);
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    expect(ticks.length).toBeLessThanOrEqual(6);
    expect(ticks.at(-1)!).toBeLessThanOrEqual(total);
  }
});

test("single-key shortcuts only act where they belong, and can be turned off (WCAG 2.1.4)", () => {
  // On an explorer page (pageWide): with nothing else focused, or focus inside the explorer.
  expect(shortcutInScope({ focus: "inside", pageWide: true, enabled: true })).toBe(true);
  expect(shortcutInScope({ focus: "page", pageWide: true, enabled: true })).toBe(true);
  // A button or link elsewhere on the page keeps its keys.
  expect(shortcutInScope({ focus: "elsewhere", pageWide: true, enabled: true })).toBe(false);
  // The landing page's explorer (not pageWide) only listens while it has focus.
  expect(shortcutInScope({ focus: "page", pageWide: false, enabled: true })).toBe(false);
  expect(shortcutInScope({ focus: "inside", pageWide: false, enabled: true })).toBe(true);
  // Turned off in the guide: never.
  expect(shortcutInScope({ focus: "inside", pageWide: true, enabled: false })).toBe(false);
});

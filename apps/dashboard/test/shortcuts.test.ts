import { expect, test } from "vitest";
import { shortcutAction, timeTicks } from "@/lib/shortcuts";

const key = (k: string, extra: Partial<Parameters<typeof shortcutAction>[0]> = {}) =>
  shortcutAction({ key: k, metaKey: false, ctrlKey: false, altKey: false, editable: false, ...extra });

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

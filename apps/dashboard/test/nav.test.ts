import { expect, test } from "vitest";
import { isCurrent } from "@/lib/nav";

test("a section link is current on its page and everything under it", () => {
  expect(isCurrent("/docs", "/docs")).toBe(true);
  expect(isCurrent("/docs/quickstart", "/docs")).toBe(true);
  expect(isCurrent("/projects/abc/settings", "/projects")).toBe(true);
});

test("but not on pages that merely start with the same letters", () => {
  expect(isCurrent("/docsearch", "/docs")).toBe(false);
  expect(isCurrent("/demo", "/docs")).toBe(false);
});

test("the home link is current only on the home page", () => {
  expect(isCurrent("/", "/")).toBe(true);
  expect(isCurrent("/docs", "/")).toBe(false);
});

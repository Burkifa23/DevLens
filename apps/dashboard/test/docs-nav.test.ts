import { expect, test } from "vitest";
import { DOCS, docNeighbours } from "@/lib/docs-nav";

test("every docs page has a unique /docs href and a title", () => {
  const hrefs = DOCS.map((d) => d.href);
  expect(new Set(hrefs).size).toBe(hrefs.length);
  expect(hrefs[0]).toBe("/docs");
  for (const d of DOCS) {
    expect(d.href).toMatch(/^\/docs(\/[a-z-]+)?$/);
    expect(d.title.length).toBeGreaterThan(0);
  }
});

test("docNeighbours gives the previous and next page in reading order", () => {
  expect(docNeighbours("/docs")).toEqual({ prev: null, next: DOCS[1] });
  expect(docNeighbours(DOCS[1]!.href)).toEqual({ prev: DOCS[0], next: DOCS[2] });
  expect(docNeighbours(DOCS.at(-1)!.href).next).toBeNull();
  expect(docNeighbours("/docs/nope")).toEqual({ prev: null, next: null });
});

test("Other languages comes right after the Quickstart", () => {
  const hrefs = DOCS.map((d) => d.href);
  expect(hrefs.indexOf("/docs/other-languages")).toBe(hrefs.indexOf("/docs/quickstart") + 1);
});

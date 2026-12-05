import { expect, test } from "vitest";
import { cutText, sanitizeSpan } from "./sanitize.ts";
import { SpanSchema, type StoredSpan } from "./span.ts";
import { validSpan } from "./test-fixtures.ts";

test("drops sensitive attribute keys", () => {
  const s = sanitizeSpan({
    ...validSpan,
    attributes: { authorization: "Bearer x", password: "p", cookie: "c", httpStatus: 409 },
  });
  expect(s.attributes).toEqual({ httpStatus: 409 });
});

test("redacts emails and bearer tokens in messages", () => {
  const s = sanitizeSpan({ ...validSpan, errorMessage: "dup a.b@x.com token Bearer abc.def" });
  expect(s.errorMessage).toBe("dup [email] token Bearer [redacted]");
});

test("redacts sensitive key=value pairs in free text", () => {
  const s = sanitizeSpan({
    ...validSpan,
    errorMessage: "login failed password=hunter2 session: abc123",
  });
  expect(s.errorMessage).toBe("login failed password=[redacted] session: [redacted]");
});

test("unknown attributes and unsafe source are removed", () => {
  const clean = sanitizeSpan({
    ...validSpan,
    source: { file: "../private.ts", line: 1 },
    attributes: { customPayload: "private data", httpStatus: 409 },
  });
  expect(clean.attributes).toEqual({ httpStatus: 409 });
  expect(clean.source).toBeUndefined();
});

test.each([
  "/home/app/src/x.ts",
  "C:/Users/me/x.ts",
  "C:\\Users\\me\\x.ts",
  "src/../../etc/passwd",
  "file:///src/x.ts",
  "src/x\u0000.ts",
])("rejects unsafe source path %s", (file) => {
  expect(sanitizeSpan({ ...validSpan, source: { file, line: 3 } }).source).toBeUndefined();
});

test("keeps safe repo-relative source with a positive line", () => {
  const source = { file: "apps/demo-app/services/registration.ts", line: 14 };
  expect(sanitizeSpan({ ...validSpan, source }).source).toEqual(source);
  expect(sanitizeSpan({ ...validSpan, source: { ...source, line: 0 } }).source).toBeUndefined();
});

test("strips query, fragment and origin from the path attribute", () => {
  expect(
    sanitizeSpan({ ...validSpan, attributes: { path: "/api/reset?token=abc#x" } }).attributes.path,
  ).toBe("/api/reset");
  expect(
    sanitizeSpan({ ...validSpan, attributes: { path: "https://user:pw@host/api/x?q=1" } })
      .attributes.path,
  ).toBe("/api/x");
});

test("truncates long strings to 500 chars", () => {
  expect(sanitizeSpan({ ...validSpan, errorMessage: "x".repeat(2000) }).errorMessage!.length).toBe(
    500,
  );
});

test("preserves server-derived provenance and does not mutate input", () => {
  const stored: StoredSpan = {
    ...validSpan,
    errorMessage: "a@b.co",
    ingestSource: "server-secret",
  };
  const clean = sanitizeSpan(stored);
  expect(clean.ingestSource).toBe("server-secret");
  expect(stored.errorMessage).toBe("a@b.co");
});

// A name the schema rejects would make ingest refuse the whole batch (up to 100 spans of other
// traces too), so the sanitizer, which both SDKs run before sending, must always leave a valid
// name.
test("names are cut to the schema's 200 characters, so one long fetch URL can't sink a batch", () => {
  const clean = sanitizeSpan({ ...validSpan, name: "fetch GET /" + "x".repeat(250) });
  expect(clean.name).toHaveLength(200);
  expect(SpanSchema.safeParse(clean).success).toBe(true);
});

test("an empty name gets a placeholder instead of failing the schema", () => {
  const clean = sanitizeSpan({ ...validSpan, name: "" });
  expect(clean.name).toBe("(unnamed span)");
  expect(SpanSchema.safeParse(clean).success).toBe(true);
});

test("a long name is cut at 200 without leaving half an emoji, and still fits the schema", () => {
  const name = "a".repeat(199) + "😀tail"; // the emoji straddles the 200th unit
  const out = sanitizeSpan({ ...validSpan, name }).name;
  expect(out).toBe("a".repeat(199));
  expect(out).not.toMatch(/[\uD800-\uDBFF]$/);
  expect(SpanSchema.safeParse({ ...validSpan, name: out }).success).toBe(true);
});

test("cutText keeps whole characters and never exceeds the limit", () => {
  expect(cutText("ab😀", 3)).toBe("ab");
  expect(cutText("ab😀", 4)).toBe("ab😀");
  expect(cutText("short", 200)).toBe("short");
});

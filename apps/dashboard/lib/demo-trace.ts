/**
 * The sample trace behind `/demo` and the landing page: registering the same email twice.
 *
 * It copies what the SDKs emit for that failure, and its `file:line` values point at real lines in
 * apps/demo-app. Only the ids and times are made up.
 */
import type { StoredSpan } from "@devlenshq/shared";

const TRACE_ID = "de300000000000000000000000000001";
const T0 = Date.parse("2026-12-01T09:30:00.000Z");

/** Span id number n as 16 hex characters. */
const id = (n: number) => `de30${n.toString(16).padStart(12, "0")}`;
/** ISO timestamp `ms` milliseconds after the trace started. */
const at = (ms: number) => new Date(T0 + ms).toISOString();

const DUPLICATE_EMAIL = "P2002: Unique constraint failed on the constraint: `DemoUser_email_key`";

/** The duplicate-registration trace, root first. */
export const demoTrace: StoredSpan[] = [
  {
    id: id(1),
    traceId: TRACE_ID,
    name: "Submit registration",
    kind: "browser",
    startTime: at(0),
    durationMs: 121,
    status: "error",
    attributes: {},
    ingestSource: "browser-public",
  },
  {
    id: id(2),
    traceId: TRACE_ID,
    parentSpanId: id(1),
    name: "fetch POST /api/register",
    kind: "browser",
    startTime: at(1),
    durationMs: 119,
    status: "error",
    attributes: { method: "POST", path: "/api/register", httpStatus: 409 },
    ingestSource: "browser-public",
  },
  {
    id: id(3),
    traceId: TRACE_ID,
    parentSpanId: id(2),
    name: "POST /api/register",
    kind: "http",
    startTime: at(3),
    durationMs: 117,
    status: "ok",
    attributes: { method: "POST", path: "/api/register", httpStatus: 409 },
    ingestSource: "server-secret",
  },
  {
    id: id(4),
    traceId: TRACE_ID,
    parentSpanId: id(3),
    name: "RegistrationService.registerUser",
    kind: "function",
    startTime: at(4),
    durationMs: 115,
    status: "error",
    errorMessage: DUPLICATE_EMAIL,
    source: { file: "apps/demo-app/app/api/register/route.ts", line: 26 },
    attributes: {},
    ingestSource: "server-secret",
  },
  {
    id: id(5),
    traceId: TRACE_ID,
    parentSpanId: id(4),
    name: "DemoUser.create",
    kind: "database",
    startTime: at(5),
    durationMs: 113,
    status: "error",
    errorMessage: DUPLICATE_EMAIL,
    source: { file: "apps/demo-app/services/registration.ts", line: 14 },
    attributes: { model: "DemoUser", operation: "create" },
    ingestSource: "server-secret",
  },
];

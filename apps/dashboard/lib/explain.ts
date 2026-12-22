/**
 * The walk-through: the failing path as plain-language steps. Every sentence is filled in from span
 * fields, with no AI, so nothing can be made up.
 */
import type { StoredSpan } from "@devlenshq/shared";
import { failurePath } from "@/lib/trace-graph";
import { PRISMA_MEANINGS, prismaCode } from "@/lib/span-labels";

/** One step of the walk-through. `rootCause` is true only on the last one. */
export type Step = {
  spanId: string;
  title: string;
  text: string;
  source?: { file: string; line: number };
  rootCause: boolean;
};

/** "METHOD path" when both attributes exist, else `fallback`. */
function request(span: StoredSpan, fallback: string): string {
  const { method, path } = span.attributes;
  return typeof method === "string" && typeof path === "string" ? `${method} ${path}` : fallback;
}

/** "Model.operation" when both attributes exist, else the span name. */
function query(span: StoredSpan): string {
  const { model, operation } = span.attributes;
  return typeof model === "string" && typeof operation === "string"
    ? `${model}.${operation}`
    : span.name;
}

/** The sentence for one span, before any root-cause suffix. */
function sentence(span: StoredSpan): string {
  const status = span.attributes.httpStatus;
  const failed = span.status === "error";
  switch (span.kind) {
    case "browser":
      if (typeof span.attributes.method !== "string")
        return `You triggered "${span.name}" in the browser.`;
      return (
        `The browser sent ${request(span, span.name)}` +
        (typeof status === "number" ? ` and got ${status} back.` : ".")
      );
    case "http":
      return (
        `The server handled ${request(span, span.name)}` +
        (typeof status === "number" ? ` and answered ${status}.` : ".")
      );
    case "function":
      return `The server ran ${span.name}` + (failed ? ", which failed." : ".");
    case "database": {
      if (!failed) return `The database ran ${query(span)}.`;
      const code = prismaCode(span.errorMessage);
      if (!code) return `The database could not run ${query(span)}.`;
      const meaning = PRISMA_MEANINGS[code];
      return (
        `The database rejected ${query(span)} with ${code}` + (meaning ? ` (${meaning}).` : ".")
      );
    }
  }
}

/**
 * Turns the failing path into steps, root first. Only the last one says it failed: earlier spans
 * failed because the error passed through them, and saying so each time would read as several
 * errors.
 */
export function explainSteps(spans: StoredSpan[]): Step[] {
  const path = failurePath(spans);
  return path.map((span, i) => {
    const last = i === path.length - 1;
    let text = sentence(span);
    if (last) {
      // A Prisma code is already explained above. Otherwise quote the error message.
      if (!prismaCode(span.errorMessage)) {
        if (span.errorMessage) text += ` It failed with "${span.errorMessage}".`;
        else if (span.kind !== "function") text += " It failed.";
      }
      text += " This is where it broke.";
    }
    return {
      spanId: span.id,
      title: span.name,
      text,
      ...(span.source && { source: span.source }),
      rootCause: last,
    };
  });
}

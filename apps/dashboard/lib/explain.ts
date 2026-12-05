/**
 * The walk-through: the failing path told as numbered, plain-language steps.
 *
 * Every sentence is filled in from span fields (kind, name, the sanitized attributes, the
 * error message and the Prisma code at its start). There is no AI here on purpose: the same
 * trace always gives the same words, each word can be traced back to a field, and nothing
 * can be made up. That makes it safe to show to a developer and easy to explain in a viva.
 */
import type { StoredSpan } from "@devlenshq/shared";
import { failurePath } from "@/lib/trace-graph";
import { PRISMA_MEANINGS, prismaCode } from "@/lib/span-labels";

/**
 * One step of the walk-through.
 * - `title`: the span's name; `text`: one or two sentences about what happened there.
 * - `source`: the span's own recorded `file:line`, when it has one (never guessed).
 * - `rootCause`: true only on the last step, the deepest failing span.
 */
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
 * Turns the failing path (`failurePath`) into walk-through steps, root first. Returns `[]` when
 * nothing failed, so the explorer can hide the walk-through.
 *
 * Only the last step mentions the failure itself ("It failed with …", "This is where it
 * broke."). Earlier spans are usually flagged only because the error bubbled up through them,
 * and saying "it failed" on each would read as several separate errors.
 */
export function explainSteps(spans: StoredSpan[]): Step[] {
  const path = failurePath(spans);
  return path.map((span, i) => {
    const last = i === path.length - 1;
    let text = sentence(span);
    if (last) {
      // A Prisma code is already explained above. Otherwise quote the error message: it is the
      // most useful fact for the developer (e.g. a TypeError thrown in a service function). With
      // no message, say only that it failed, unless "which failed" already said so.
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

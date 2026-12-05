import "@/lib/devlens";
import { span, withDevLens } from "@devlenshq/sdk-node";
import { Prisma } from "@/generated/prisma/client";
import { registerUser, type RegistrationInput } from "@/services/registration";

// AsyncLocalStorage, which links spans to their request, needs the Node runtime, not Edge.
export const runtime = "nodejs";

/** Reads `{ email, name }` from the body; anything else (bad JSON, missing fields) is null. */
function toInput(body: unknown): RegistrationInput | null {
  const { email, name } = (body ?? {}) as Record<string, unknown>;
  if (typeof email !== "string" || typeof name !== "string" || !email.trim() || !name.trim())
    return null;
  return { email: email.trim(), name: name.trim() };
}

/**
 * `POST /api/register` `{ email, name }` → 201 created, 400 bad input,
 * 409 `{ error: "Email already registered" }` on a duplicate email.
 * `withDevLens` records the `http` span and continues the browser's trace
 * through the `traceparent` header; `span` adds the `function` span.
 */
export const POST = withDevLens("POST /api/register", async (req) => {
  // A body that isn't JSON becomes null, so it gets a 400 below instead of an unhandled error.
  const input = toInput(await req.json().catch(() => null));
  if (!input) return Response.json({ error: "Email and name are required" }, { status: 400 });
  try {
    const user = await span("RegistrationService.registerUser", () => registerUser(input));
    return Response.json({ id: user.id }, { status: 201 });
  } catch (err) {
    // P2002 = unique constraint failed. A returned 409 is a handled answer, so the http span
    // stays `ok`; the function and database spans below it still show the real error.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return Response.json({ error: "Email already registered" }, { status: 409 });
    }
    throw err;
  }
});

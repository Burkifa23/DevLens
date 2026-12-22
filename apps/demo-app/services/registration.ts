import { prisma } from "@/lib/db";

/** What a visitor submits on the registration form. The route checks both are non-empty. */
export type RegistrationInput = { email: string; name: string };

/**
 * Saves a new demo user. `email` is unique, so registering the same address twice
 * makes Prisma throw. The error is left uncaught here on purpose: this is one of the
 * demo app's failure scenarios, and the route turns it into a 409.
 *
 * Keep the query below on its current line: tests and the sample trace point at it.
 */
export async function registerUser(input: RegistrationInput): Promise<{ id: string }> {
  return await prisma.demoUser.create({
    data: { email: input.email, name: input.name },
    select: { id: true },
  });
}

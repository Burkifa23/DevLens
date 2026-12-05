import { prisma } from "@/lib/db";

/** What a visitor submits on the registration form. The route checks both are non-empty. */
export type RegistrationInput = { email: string; name: string };

/**
 * Saves a new demo user. Intentional failure scenario 1: `email` is unique, so
 * registering the same address twice makes Prisma throw P2002. It is deliberately
 * not caught here: the `DemoUser.create` database span records the error with this
 * file and line as its source, and the route turns it into a 409. Keep the query on
 * line 14: the dashboard's test fixture (Task 9) expects `registration.ts:14`.
 */
export async function registerUser(input: RegistrationInput): Promise<{ id: string }> {
  return await prisma.demoUser.create({
    data: { email: input.email, name: input.name },
    select: { id: true },
  });
}

"use server";

import bcrypt from "bcryptjs";
import { AuthError, CredentialsSignin } from "next-auth";
import { headers } from "next/headers";
import { z } from "zod";
import { signIn } from "@/auth";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { sendVerification } from "@/lib/account-email";
import { clientIp, loginAllowed } from "@/lib/login-guard";
import { PasswordSchema } from "@/lib/password";

/** What the login/signup forms show after a submit: nothing, or one error message. */
export type FormState = {
  error?: string;
  /** The email the user typed, sent back with an error so the form keeps it (the password is cleared on purpose). */
  email?: string;
};

const SignUpSchema = z.object({
  email: z.email("Enter a valid email address").transform((e) => e.trim().toLowerCase()),
  password: PasswordSchema,
});

/**
 * Creates a dashboard account. Stores only a bcrypt hash (cost 12) of the
 * password; emails are trimmed and lowercased so `A@B.co` and `a@b.co` are the
 * same account.
 *
 * Duplicate emails are detected from the database's unique constraint
 * (Prisma error P2002) rather than by checking first, so two simultaneous
 * sign-ups with one email cannot both succeed.
 *
 * Then emails a link to confirm the address (`ip` counts toward the send limit). Email trouble
 * never fails sign-up: the user can resend from the banner.
 */
export async function signUp(formData: FormData, ip = "unknown"): Promise<FormState> {
  const parsed = SignUpSchema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const { email, password } = parsed.data;
  try {
    const user = await prisma.user.create({ data: { email, passwordHash: await bcrypt.hash(password, 12) } });
    await sendVerification(user.id, ip).catch(() => undefined);
    return {};
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { error: "Email already registered" };
    }
    throw e;
  }
}

/**
 * Login form action. On success Auth.js sets the session cookie and redirects
 * to /projects (the redirect is thrown, so it must not be caught here). Any
 * credential failure gets the same message, so the form never reveals whether
 * an email is registered; too many failures (lib/login-guard.ts) get their own.
 */
export async function logIn(_prev: FormState, formData: FormData): Promise<FormState> {
  // Checked here as well as in `authorize`, so the form can say why: Auth.js reports every
  // credentials failure to us the same way.
  const typed = String(formData.get("email") ?? "");
  if (!loginAllowed(typed.trim().toLowerCase(), clientIp(await headers()))) {
    return { error: "Too many attempts for this account. Wait 15 minutes, then try again.", email: typed };
  }
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      redirectTo: "/projects",
    });
    return {};
  } catch (e) {
    const email = String(formData.get("email") ?? "");
    if (e instanceof CredentialsSignin && e.code === "rate_limited") {
      return { error: "Too many attempts for this account. Wait 15 minutes, then try again.", email };
    }
    if (e instanceof AuthError) return { error: "That email and password don't match an account. Check them and try again, or sign up.", email };
    throw e;
  }
}

/** Signup form action: creates the account, then logs straight in. */
export async function signUpAndLogIn(prev: FormState, formData: FormData): Promise<FormState> {
  const result = await signUp(formData, clientIp(await headers()));
  return result.error ? { ...result, email: String(formData.get("email") ?? "") } : logIn(prev, formData);
}

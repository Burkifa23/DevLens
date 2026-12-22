"use server";

import bcrypt from "bcryptjs";
import { AuthError, CredentialsSignin } from "next-auth";
import { headers } from "next/headers";
import { z } from "zod";
import { signIn } from "@/auth";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import {
  confirmEmail,
  requestPasswordReset,
  resetPassword,
  sendVerification,
} from "@/lib/account-email";
import { afterResponse } from "@/lib/after-response";
import { clientIp, loginAllowed, signUpAllowed } from "@/lib/login-guard";
import { PasswordSchema } from "@/lib/password";
import { requireUserId } from "@/lib/session";

/** What the login/signup forms show after a submit: nothing, or one error message. */
export type FormState = {
  error?: string;
  /**
   * The email the user typed, sent back with an error so the form keeps it (the password is cleared
   * on purpose).
   */
  email?: string;
};

const SignUpSchema = z.object({
  email: z.email("Enter a valid email address").transform((e) => e.trim().toLowerCase()),
  password: PasswordSchema,
});

/**
 * Creates an account and emails a link to confirm the address.
 *
 * Duplicate emails are caught from the unique constraint (P2002), not checked first, so two
 * simultaneous sign-ups can't both succeed. Email trouble never fails sign-up: the banner can
 * resend.
 */
export async function signUp(formData: FormData, ip = "unknown"): Promise<FormState> {
  const parsed = SignUpSchema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const { email, password } = parsed.data;
  try {
    const user = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(password, 12) },
    });
    await afterResponse(() => sendVerification(user.id, ip));
    return {};
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { error: "Email already registered" };
    }
    throw e;
  }
}

/**
 * Login form action. On success Auth.js throws a redirect, so it must not be caught here. Every
 * credential failure gets the same message, so the form never reveals who has an account.
 */
export async function logIn(_prev: FormState, formData: FormData): Promise<FormState> {
  // Checked here as well as in `authorize`, so the form can say why: Auth.js reports every
  // credentials failure to us the same way.
  const typed = String(formData.get("email") ?? "");
  if (!loginAllowed(typed.trim().toLowerCase(), clientIp(await headers()))) {
    return {
      error: "Too many attempts for this account. Wait 15 minutes, then try again.",
      email: typed,
    };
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
      return {
        error: "Too many attempts for this account. Wait 15 minutes, then try again.",
        email,
      };
    }
    if (e instanceof AuthError)
      return {
        error:
          "That email and password don't match an account. Check them and try again, or sign up.",
        email,
      };
    throw e;
  }
}

/** Signup form action: creates the account, then logs straight in. */
export async function signUpAndLogIn(prev: FormState, formData: FormData): Promise<FormState> {
  const ip = clientIp(await headers());
  // Limited here, in the form action, rather than in `signUp`, which tests call directly. Only
  // attempts that pass the form's checks count: they are the ones that cost a bcrypt hash.
  const valid = SignUpSchema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  }).success;
  if (valid && !signUpAllowed(ip)) {
    return {
      error: "Too many sign-ups from this network. Wait 15 minutes, then try again.",
      email: String(formData.get("email") ?? ""),
    };
  }
  const result = await signUp(formData, ip);
  return result.error
    ? { ...result, email: String(formData.get("email") ?? "") }
    : logIn(prev, formData);
}

/**
 * Forgot password form: emails a reset link if the address has an account (lib/account-email.ts).
 * Always answers the same, so the page never reveals whether an address is registered.
 */
export async function forgotPasswordAction(
  _prev: { sent?: boolean },
  formData: FormData,
): Promise<{ sent?: boolean }> {
  const email = String(formData.get("email") ?? "");
  const ip = clientIp(await headers());
  // After the response: the answer comes at once, in the same time for every address.
  await afterResponse(() => requestPasswordReset(email, ip));
  return { sent: true };
}

/** Reset password form, bound to the link's token. A too-short password keeps the link usable. */
export async function resetPasswordAction(
  token: string,
  _prev: { error?: string; expired?: boolean },
  formData: FormData,
): Promise<{ error?: string; expired?: boolean }> {
  const result = await resetPassword(token, String(formData.get("password") ?? ""));
  if (result === "done") redirect("/login?reset=1");
  if (result === "invalid-token")
    return {
      error: "This link has expired or was already used. Ask for a new one.",
      expired: true,
    };
  return result;
}

/**
 * The banner's Resend button: emails a new confirm link to the logged-in user, within the send
 * limits.
 */
export async function resendVerificationAction(): Promise<{ note: string }> {
  const result = await sendVerification(await requireUserId(), clientIp(await headers()));
  if (result === "limited") return { note: "Wait a few minutes before sending another." };
  if (result === "already-verified") return { note: "Your email is already confirmed." };
  return { note: "Sent. Check your inbox." };
}

/**
 * The "Confirm my email" button. A POST on purpose: mail scanners open links on their own, and
 * could otherwise confirm an account a stranger created with your address.
 */
export async function confirmEmailAction(token: string): Promise<void> {
  redirect((await confirmEmail(token)) ? "/verify-email?confirmed=1" : "/verify-email");
}

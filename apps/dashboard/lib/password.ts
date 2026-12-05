import { z } from "zod";

/**
 * The rules for a new password, shared by sign-up and password reset: at least 10 characters, and
 * at most 72 bytes, because bcrypt only uses the first 72 and would silently cut a longer one.
 */
export const PasswordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .refine(
    (p) => new TextEncoder().encode(p).length <= 72,
    "Password must be at most 72 characters",
  );

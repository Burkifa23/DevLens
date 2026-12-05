/** Email send limits (lib/email-guard.ts): 3 per address and 20 per IP in 15 minutes. */
import { beforeEach, expect, test } from "vitest";
import {
  EMAIL_WINDOW_MS,
  EMAILS_PER_ADDRESS,
  EMAILS_PER_IP,
  emailAllowed,
  resetEmailGuard,
} from "@/lib/email-guard";

beforeEach(resetEmailGuard);
const T = 1_000_000;

test("an address gets 3 emails per 15 minutes, then waits for the window", () => {
  for (let i = 0; i < EMAILS_PER_ADDRESS; i++)
    expect(emailAllowed("a@b.co", `10.0.0.${i}`, T)).toBe(true);
  expect(emailAllowed("a@b.co", "10.9.9.9", T)).toBe(false);
  expect(emailAllowed("a@b.co", "10.9.9.9", T + EMAIL_WINDOW_MS)).toBe(true);
});

test("capitals and spaces count as the same address", () => {
  for (let i = 0; i < EMAILS_PER_ADDRESS; i++)
    expect(emailAllowed(" You@Example.COM ", `10.0.0.${i}`, T)).toBe(true);
  expect(emailAllowed("you@example.com", "10.9.9.9", T)).toBe(false);
});

test("one IP gets 20 emails per 15 minutes, whatever the addresses", () => {
  for (let i = 0; i < EMAILS_PER_IP; i++)
    expect(emailAllowed(`u${i}@b.co`, "10.0.0.1", T)).toBe(true);
  expect(emailAllowed("another@b.co", "10.0.0.1", T)).toBe(false);
});

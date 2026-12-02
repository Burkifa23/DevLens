import { beforeEach, expect, test } from "vitest";
import {
  clearLoginFailuresFor,
  clientIp,
  LOGIN_FAILURES_PER_EMAIL,
  LOGIN_FAILURES_PER_EMAIL_AND_IP,
  LOGIN_FAILURES_PER_IP,
  LOGIN_WINDOW_MS,
  loginAllowed,
  recordLoginFailure,
  recordLoginSuccess,
  resetLoginGuard,
  SIGNUPS_PER_IP,
  signUpAllowed,
} from "@/lib/login-guard";

beforeEach(resetLoginGuard);
const T = 1_000_000;

test("5 failures for one email from one IP block that email from that IP only", () => {
  for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL_AND_IP; i++) {
    expect(loginAllowed("a@b.co", "10.0.0.1", T)).toBe(true);
    recordLoginFailure("a@b.co", "10.0.0.1", T);
  }
  expect(loginAllowed("a@b.co", "10.0.0.1", T)).toBe(false);
  // The real owner, on their own connection, is not locked out by someone else's guesses.
  expect(loginAllowed("a@b.co", "10.9.9.9", T)).toBe(true);
  expect(loginAllowed("other@b.co", "10.0.0.1", T)).toBe(true); // other accounts are unaffected
  expect(loginAllowed("a@b.co", "10.0.0.1", T + LOGIN_WINDOW_MS)).toBe(true); // the window passes
});

test("guessing one email from many IPs is still capped, at 50 failures", () => {
  let n = 0;
  for (let ip = 0; n < LOGIN_FAILURES_PER_EMAIL && ip < 1000; ip++) {
    for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL_AND_IP && n < LOGIN_FAILURES_PER_EMAIL; i++, n++) recordLoginFailure("a@b.co", `10.0.${ip}.1`, T);
  }
  expect(loginAllowed("a@b.co", "10.9.9.9", T)).toBe(false);
  expect(loginAllowed("other@b.co", "10.9.9.9", T)).toBe(true);
});

test("one IP trying many emails is blocked after 30 failures", () => {
  for (let i = 0; i < LOGIN_FAILURES_PER_IP; i++) recordLoginFailure(`user${i}@b.co`, "10.0.0.1", T);
  expect(loginAllowed("fresh@b.co", "10.0.0.1", T)).toBe(false);
  expect(loginAllowed("fresh@b.co", "10.0.0.2", T)).toBe(true);
});

test("a successful login clears that email's failures from that IP", () => {
  for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL_AND_IP - 1; i++) recordLoginFailure("a@b.co", "10.0.0.1", T);
  recordLoginSuccess("a@b.co", "10.0.0.1");
  recordLoginFailure("a@b.co", "10.0.0.1", T);
  expect(loginAllowed("a@b.co", "10.0.0.1", T)).toBe(true);
});

test("a password reset clears every count for that email, so the owner can always get back in", () => {
  for (let ip = 0; ip < 10; ip++) for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL_AND_IP; i++) recordLoginFailure("a@b.co", `10.0.${ip}.1`, T);
  expect(loginAllowed("a@b.co", "10.0.0.1", T)).toBe(false);
  clearLoginFailuresFor("a@b.co");
  expect(loginAllowed("a@b.co", "10.0.0.1", T)).toBe(true);
  expect(loginAllowed("a@b.co", "10.9.9.9", T)).toBe(true);
});

test("clientIp prefers the headers the platform sets over the X-Forwarded-For a client can write", () => {
  const h = (init: Record<string, string>) => new Headers(init);
  // Cloudflare (in front of Render) overwrites CF-Connecting-IP; the client's own XFF entry is ignored.
  expect(clientIp(h({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4, 203.0.113.7" }))).toBe("203.0.113.7");
  expect(clientIp(h({ "true-client-ip": "203.0.113.8", "x-forwarded-for": "1.2.3.4" }))).toBe("203.0.113.8");
  // Without those (local dev, other hosts) it falls back to the first X-Forwarded-For entry, then X-Real-IP.
  expect(clientIp(h({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1");
  expect(clientIp(h({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
  expect(clientIp(undefined)).toBe("unknown");
  expect(clientIp(h({ "cf-connecting-ip": "  " , "x-real-ip": "198.51.100.3" }))).toBe("198.51.100.3");
});

test("sign-up: at most 10 attempts per IP per window (each costs a bcrypt hash and can probe emails)", () => {
  for (let i = 0; i < SIGNUPS_PER_IP; i++) expect(signUpAllowed("10.0.0.1", T)).toBe(true);
  expect(signUpAllowed("10.0.0.1", T)).toBe(false);
  expect(signUpAllowed("10.0.0.2", T)).toBe(true); // other IPs are unaffected
  expect(signUpAllowed("10.0.0.1", T + LOGIN_WINDOW_MS)).toBe(true); // the window passes
});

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
  trackedCounts,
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
    for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL_AND_IP && n < LOGIN_FAILURES_PER_EMAIL; i++, n++)
      recordLoginFailure("a@b.co", `10.0.${ip}.1`, T);
  }
  expect(loginAllowed("a@b.co", "10.9.9.9", T)).toBe(false);
  expect(loginAllowed("other@b.co", "10.9.9.9", T)).toBe(true);
});

test("one IP trying many emails is blocked after 30 failures", () => {
  for (let i = 0; i < LOGIN_FAILURES_PER_IP; i++)
    recordLoginFailure(`user${i}@b.co`, "10.0.0.1", T);
  expect(loginAllowed("fresh@b.co", "10.0.0.1", T)).toBe(false);
  expect(loginAllowed("fresh@b.co", "10.0.0.2", T)).toBe(true);
});

test("a successful login clears that email's failures from that IP", () => {
  for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL_AND_IP - 1; i++)
    recordLoginFailure("a@b.co", "10.0.0.1", T);
  recordLoginSuccess("a@b.co", "10.0.0.1");
  recordLoginFailure("a@b.co", "10.0.0.1", T);
  expect(loginAllowed("a@b.co", "10.0.0.1", T)).toBe(true);
});

test("a password reset clears every count for that email, so the owner can always get back in", () => {
  for (let ip = 0; ip < 10; ip++)
    for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL_AND_IP; i++)
      recordLoginFailure("a@b.co", `10.0.${ip}.1`, T);
  expect(loginAllowed("a@b.co", "10.0.0.1", T)).toBe(false);
  clearLoginFailuresFor("a@b.co");
  expect(loginAllowed("a@b.co", "10.0.0.1", T)).toBe(true);
  expect(loginAllowed("a@b.co", "10.9.9.9", T)).toBe(true);
});

test("clientIp trusts X-Real-IP, which Railway's edge sets, over headers a client can write", () => {
  const h = (init: Record<string, string>) => new Headers(init);
  // Railway overwrites X-Real-IP; a client's own XFF entry and CF-Connecting-IP (passed through
  // unchanged) are ignored.
  expect(
    clientIp(
      h({
        "x-real-ip": "203.0.113.7",
        "x-forwarded-for": "1.2.3.4, 203.0.113.7",
        "cf-connecting-ip": "5.6.7.8",
      }),
    ),
  ).toBe("203.0.113.7");
  // Without it (local development) it falls back to the first X-Forwarded-For entry.
  expect(clientIp(h({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1");
  expect(clientIp(undefined)).toBe("unknown");
  expect(clientIp(h({ "x-real-ip": "  ", "x-forwarded-for": "198.51.100.3" }))).toBe(
    "198.51.100.3",
  );
});

test("CF-Connecting-IP isn't trusted: Railway passes a client's own copy through unchanged", () => {
  expect(clientIp(new Headers({ "cf-connecting-ip": "203.0.113.8" }))).toBe("unknown");
});

test("sign-up: at most SIGNUPS_PER_IP attempts per network per window (each costs a bcrypt hash and can probe emails)", () => {
  for (let i = 0; i < SIGNUPS_PER_IP; i++) expect(signUpAllowed("10.0.0.1", T)).toBe(true);
  expect(signUpAllowed("10.0.0.1", T)).toBe(false);
  expect(signUpAllowed("10.0.0.2", T)).toBe(true); // other IPs are unaffected
  expect(signUpAllowed("10.0.0.1", T + LOGIN_WINDOW_MS)).toBe(true); // the window passes
});

test("IPv6: one connection's whole /64 network counts as one client", () => {
  const ip = (a: string) => clientIp(new Headers({ "x-real-ip": a }));
  // Two addresses a single home or phone connection can switch between freely.
  expect(ip("2001:db8:1:2:aaaa::1")).toBe(ip("2001:db8:1:2:bbbb:cccc:dddd:9"));
  expect(ip("2001:db8:1:2::5")).toBe("2001:db8:1:2::/64");
  expect(ip("2001:db8::1")).toBe("2001:db8:0:0::/64"); // compressed forms expand first
  // Another network is another client.
  expect(ip("2001:db8:1:3::1")).not.toBe(ip("2001:db8:1:2::1"));
  expect(ip("::ffff:203.0.113.9")).toBe("203.0.113.9"); // IPv4 written as IPv6 is just IPv4
  expect(ip("fe80::1%en0")).toBe("fe80:0:0:0::/64"); // a zone id is dropped
  expect(ip("203.0.113.9")).toBe("203.0.113.9");

  // So rotating addresses inside the /64 doesn't reset the per-IP limit.
  for (let i = 0; i < LOGIN_FAILURES_PER_IP; i++)
    recordLoginFailure(`u${i}@b.co`, ip(`2001:db8:1:2::${(i + 1).toString(16)}`), T);
  expect(loginAllowed("fresh@b.co", ip("2001:db8:1:2:ffff::1"), T)).toBe(false);
});

test("True-Client-IP isn't trusted: only Cloudflare Enterprise sets it, so elsewhere anyone can", () => {
  expect(
    clientIp(new Headers({ "true-client-ip": "203.0.113.8", "x-forwarded-for": "198.51.100.1" })),
  ).toBe("198.51.100.1");
});

test("sign-up: 30 per network per window, so a shared campus network still fits a class", () => {
  expect(SIGNUPS_PER_IP).toBe(30);
});

test("old sign-up counts are swept like login ones, so memory can't grow without bound", () => {
  for (let i = 0; i < 10_001; i++) signUpAllowed(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`, T);
  signUpAllowed("192.0.2.1", T + LOGIN_WINDOW_MS); // a later call, after every earlier window ended
  expect(trackedCounts()).toBe(1);
});

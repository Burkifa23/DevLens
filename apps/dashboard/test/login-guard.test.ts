import { beforeEach, expect, test } from "vitest";
import { LOGIN_FAILURES_PER_EMAIL, LOGIN_FAILURES_PER_IP, LOGIN_WINDOW_MS, loginAllowed, recordLoginFailure, recordLoginSuccess, resetLoginGuard } from "@/lib/login-guard";

beforeEach(resetLoginGuard);
const T = 1_000_000;

test("after 5 failed logins for one email, that email is blocked for the window, from any IP", () => {
  for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL; i++) {
    expect(loginAllowed("a@b.co", `10.0.0.${i}`, T)).toBe(true);
    recordLoginFailure("a@b.co", `10.0.0.${i}`, T);
  }
  expect(loginAllowed("a@b.co", "10.9.9.9", T)).toBe(false);
  expect(loginAllowed("other@b.co", "10.9.9.9", T)).toBe(true); // other accounts are unaffected
  expect(loginAllowed("a@b.co", "10.9.9.9", T + LOGIN_WINDOW_MS)).toBe(true); // the window passes
});

test("one IP trying many emails is blocked after 30 failures", () => {
  for (let i = 0; i < LOGIN_FAILURES_PER_IP; i++) recordLoginFailure(`user${i}@b.co`, "10.0.0.1", T);
  expect(loginAllowed("fresh@b.co", "10.0.0.1", T)).toBe(false);
  expect(loginAllowed("fresh@b.co", "10.0.0.2", T)).toBe(true);
});

test("a successful login clears that email's failures", () => {
  for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL - 1; i++) recordLoginFailure("a@b.co", "10.0.0.1", T);
  recordLoginSuccess("a@b.co");
  recordLoginFailure("a@b.co", "10.0.0.1", T);
  expect(loginAllowed("a@b.co", "10.0.0.1", T)).toBe(true);
});

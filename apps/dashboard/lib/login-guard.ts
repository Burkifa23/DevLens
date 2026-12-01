/**
 * Brute-force protection for password login: counts *failed* attempts per email and per IP in a
 * fixed 15-minute window. An email with 5 failures, or an IP with 30, is refused until the window
 * ends; a successful login clears that email's count. Counting failures only means a user who
 * types their password right is never slowed down.
 *
 * Same caveat as the ingest limiter (lib/rate-limit.ts): in memory, one server instance; a restart
 * resets the counts. bcrypt (cost 12) still makes each guess slow on top of this.
 */
export const LOGIN_FAILURES_PER_EMAIL = 5;
export const LOGIN_FAILURES_PER_IP = 30;
export const LOGIN_WINDOW_MS = 15 * 60_000;

const failures = new Map<string, { windowStart: number; count: number }>();

function current(key: string, now: number) {
  const entry = failures.get(key);
  if (!entry || now - entry.windowStart >= LOGIN_WINDOW_MS) {
    failures.delete(key);
    return undefined;
  }
  return entry;
}

const emailKey = (email: string) => `email:${email}`;
const ipKey = (ip: string) => `ip:${ip}`;

/** Whether a login attempt for `email` from `ip` may be checked at all right now. */
export function loginAllowed(email: string, ip: string, now: number = Date.now()): boolean {
  return (current(emailKey(email), now)?.count ?? 0) < LOGIN_FAILURES_PER_EMAIL && (current(ipKey(ip), now)?.count ?? 0) < LOGIN_FAILURES_PER_IP;
}

/** Counts one failed attempt against both the email and the IP. */
export function recordLoginFailure(email: string, ip: string, now: number = Date.now()): void {
  for (const key of [emailKey(email), ipKey(ip)]) {
    const entry = current(key, now) ?? { windowStart: now, count: 0 };
    entry.count += 1;
    failures.set(key, entry);
  }
  if (failures.size > 10_000) for (const [key, entry] of failures) if (now - entry.windowStart >= LOGIN_WINDOW_MS) failures.delete(key);
}

/** A correct password: forget that email's failures. */
export function recordLoginSuccess(email: string): void {
  failures.delete(emailKey(email));
}

/** Clears every count (tests). */
export function resetLoginGuard(): void {
  failures.clear();
}

/**
 * The client's IP as the proxy in front of the app reports it (Render, Vercel set
 * x-forwarded-for), for the per-IP limit. Shared by Auth.js's `authorize` and the login action.
 */
export function clientIp(headers: Headers | undefined): string {
  return headers?.get("x-forwarded-for")?.split(",")[0]?.trim() || headers?.get("x-real-ip") || "unknown";
}

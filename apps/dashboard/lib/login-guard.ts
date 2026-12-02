/**
 * Brute-force protection for password login: counts *failed* attempts in a fixed 15-minute
 * window, at three levels:
 *
 * - **email + IP: 5.** Stops one attacker guessing one account. It is per IP on purpose: if the
 *   limit were per email alone, anyone could lock the real owner out by failing 5 times every
 *   15 minutes (the owner's own correct password would be refused too).
 * - **IP: 30.** Stops one IP spraying guesses across many accounts.
 * - **email: 50.** Stops guessing one account from many IPs. Locking an owner out this way takes
 *   at least 10 IPs every 15 minutes, and a password reset clears it (`clearLoginFailuresFor`).
 *
 * A successful login clears its email + IP count. Counting failures only means a user who types
 * their password right is never slowed down.
 *
 * Same caveat as the ingest limiter (lib/rate-limit.ts): in memory, one server instance; a restart
 * resets the counts. bcrypt (cost 12) still makes each guess slow on top of this.
 */
export const LOGIN_FAILURES_PER_EMAIL_AND_IP = 5;
export const LOGIN_FAILURES_PER_IP = 30;
export const LOGIN_FAILURES_PER_EMAIL = 50;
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
// "\n" can't appear in a normalized email, so the pair key can't collide with another pair.
const pairKey = (email: string, ip: string) => `pair:${email}\n${ip}`;
const count = (key: string, now: number) => current(key, now)?.count ?? 0;

/** Whether a login attempt for `email` from `ip` may be checked at all right now. */
export function loginAllowed(email: string, ip: string, now: number = Date.now()): boolean {
  return (
    count(pairKey(email, ip), now) < LOGIN_FAILURES_PER_EMAIL_AND_IP &&
    count(ipKey(ip), now) < LOGIN_FAILURES_PER_IP &&
    count(emailKey(email), now) < LOGIN_FAILURES_PER_EMAIL
  );
}

/** Counts one failed attempt against the email + IP pair, the IP and the email. */
export function recordLoginFailure(email: string, ip: string, now: number = Date.now()): void {
  for (const key of [pairKey(email, ip), ipKey(ip), emailKey(email)]) {
    const entry = current(key, now) ?? { windowStart: now, count: 0 };
    entry.count += 1;
    failures.set(key, entry);
  }
  if (failures.size > 10_000) for (const [key, entry] of failures) if (now - entry.windowStart >= LOGIN_WINDOW_MS) failures.delete(key);
}

/** A correct password: forget the failures from this email + IP pair. */
export function recordLoginSuccess(email: string, ip: string): void {
  failures.delete(pairKey(email, ip));
}

/**
 * Forgets every count for `email` (its total and every email + IP pair). Called after a password
 * reset, so whoever controls the inbox can always get back in.
 */
export function clearLoginFailuresFor(email: string): void {
  failures.delete(emailKey(email));
  const prefix = `pair:${email}\n`;
  for (const key of failures.keys()) if (key.startsWith(prefix)) failures.delete(key);
}

/**
 * Sign-up attempts per IP in the same 15-minute window, counted whether they succeed or not.
 * Each one costs a bcrypt hash (CPU), and sign-up answers "Email already registered" (a plan
 * requirement), so without a limit it would be a free way to test which emails have accounts.
 */
export const SIGNUPS_PER_IP = 10;

/** Records one sign-up attempt from `ip` and says whether it may go ahead. */
export function signUpAllowed(ip: string, now: number = Date.now()): boolean {
  const key = `signup:${ip}`;
  const entry = current(key, now) ?? { windowStart: now, count: 0 };
  if (entry.count >= SIGNUPS_PER_IP) return false;
  entry.count += 1;
  failures.set(key, entry);
  return true;
}

/** Clears every count (tests). */
export function resetLoginGuard(): void {
  failures.clear();
}

const firstValue = (value: string | null | undefined) => value?.split(",")[0]?.trim() || undefined;

/**
 * The client's IP, for the per-IP limits. Shared by Auth.js's `authorize`, the login action and
 * the email-sending limits.
 *
 * Render runs behind Cloudflare, which *sets* `CF-Connecting-IP` (and on some plans
 * `True-Client-IP`) to the address it saw, replacing anything the client sent. `X-Forwarded-For`
 * is only appended to, so its first entry is whatever the client wrote and can be faked on every
 * request, giving an attacker a fresh per-IP budget each time. So the platform headers win, and
 * `X-Forwarded-For` (then `X-Real-IP`) is only the fallback for local development and other hosts.
 *
 * Don't switch to the *last* X-Forwarded-For entry: behind a CDN that is the CDN's own address,
 * shared by every user, so one person's failures would lock everyone out.
 */
export function clientIp(headers: Headers | undefined): string {
  return (
    firstValue(headers?.get("cf-connecting-ip")) ??
    firstValue(headers?.get("true-client-ip")) ??
    firstValue(headers?.get("x-forwarded-for")) ??
    firstValue(headers?.get("x-real-ip")) ??
    "unknown"
  );
}

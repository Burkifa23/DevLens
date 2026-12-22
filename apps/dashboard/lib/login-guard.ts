/**
 * Brute-force protection: counts failed logins in a 15-minute window, at three levels.
 * - **email + network: 5.** Not per email alone, or anyone could lock the owner out by failing 5
 *   times.
 * - **network: 30.** Stops one connection trying many accounts.
 * - **email: 50.** Stops many networks trying one account. This can lock the owner out, so a
 *   password reset clears it.
 *
 * In memory, on one instance: a restart resets the counts.
 */
export const LOGIN_FAILURES_PER_EMAIL_AND_IP = 5;
export const LOGIN_FAILURES_PER_IP = 30;
export const LOGIN_FAILURES_PER_EMAIL = 50;
export const LOGIN_WINDOW_MS = 15 * 60_000;

const failures = new Map<string, { windowStart: number; count: number }>();

/** Forgets counts whose window has ended, once the map is large (memory stays bounded). */
function sweep(now: number): void {
  if (failures.size > 10_000)
    for (const [key, entry] of failures)
      if (now - entry.windowStart >= LOGIN_WINDOW_MS) failures.delete(key);
}

/** How many counts are held right now (tests: shows the sweep works). */
export function trackedCounts(): number {
  return failures.size;
}

function current(key: string, now: number) {
  const entry = failures.get(key);
  // An ended window counts as no failures at all; the stale entry is dropped on the way.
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
  sweep(now);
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
 * Sign-up attempts per network. Each one costs a bcrypt hash, and "Email already registered"
 * reveals accounts, so attempts are limited. 30 leaves room for an office signing up together.
 */
export const SIGNUPS_PER_IP = 30;

/** Records one sign-up attempt from `ip` and says whether it may go ahead. */
export function signUpAllowed(ip: string, now: number = Date.now()): boolean {
  const key = `signup:${ip}`;
  const entry = current(key, now) ?? { windowStart: now, count: 0 };
  if (entry.count >= SIGNUPS_PER_IP) return false;
  entry.count += 1;
  failures.set(key, entry);
  sweep(now);
  return true;
}

/** Clears every count (tests). */
export function resetLoginGuard(): void {
  failures.clear();
}

const firstValue = (value: string | null | undefined) => value?.split(",")[0]?.trim() || undefined;

/**
 * The key the per-IP limits count by. An IPv6 address counts as its /64 network, because one
 * connection usually controls a whole /64 and could switch address to get a fresh budget.
 */
export function networkKey(address: string): string {
  const ip = address.replace(/%.*$/, ""); // a zone id ("fe80::1%en0") isn't part of the address
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(":")) return ip;
  // "::" is shorthand for a run of all-zero groups: split on it to expand it below.
  const [head, tail, extra] = ip.toLowerCase().split("::");
  if (extra !== undefined) return ip; // more than one "::" isn't an IPv6 address
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  // Refill the zero groups that "::" stood for, so every valid address has exactly 8 groups.
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return ip;
  // The first 4 groups (64 bits) are the network. Leading zeros are dropped, so two spellings of
  // the same network give the same key.
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/**
 * The client's network, for the per-IP limits.
 *
 * Railway's edge overwrites `X-Real-IP`, so a client can't fake it. `X-Forwarded-For` is only a
 * fallback for local development. Don't trust `CF-Connecting-IP` or `True-Client-IP` (clients can
 * send their own), or the last `X-Forwarded-For` entry (the proxy's address, shared by everyone).
 */
export function clientIp(headers: Headers | undefined): string {
  const address =
    firstValue(headers?.get("x-real-ip")) ?? firstValue(headers?.get("x-forwarded-for"));
  return address ? networkKey(address) : "unknown";
}

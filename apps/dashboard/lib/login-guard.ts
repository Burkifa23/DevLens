/**
 * Brute-force protection for password login: counts *failed* attempts in a fixed 15-minute
 * window, at three levels:
 *
 * - **email + IP: 5.** Stops one attacker guessing one account. It is per IP on purpose: if the
 *   limit were per email alone, anyone could lock the real owner out by failing 5 times every
 *   15 minutes (the owner's own correct password would be refused too).
 * - **IP: 30.** Stops one IP spraying guesses across many accounts.
 * - **email: 50.** Stops guessing one account from many IPs. Reaching it locks the owner out too,
 *   so a password reset clears it (`clearLoginFailuresFor`). "IP" means network here: an IPv6
 *   connection usually controls a whole /64 network (billions of addresses), so `clientIp` counts
 *   those as one client. Rotating addresses inside it gains nothing; an attacker needs ten
 *   separate networks every 15 minutes.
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
 * Sign-up attempts per network in the same 15-minute window. Each one costs a bcrypt hash (CPU),
 * and sign-up answers "Email already registered" (a plan requirement), so without a limit it would
 * be a free way to test which emails have accounts. Only attempts that pass the form's checks
 * count (the sign-up action asks), and 30 leaves room for a class signing up on one campus or
 * demo-day network.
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
 * The key the per-IP limits count by: an IPv4 address as it is; an IPv6 address as its /64
 * network ("2001:db8:1:2::/64"), because one home or phone connection usually gets a whole /64
 * and could otherwise switch address to get a fresh budget. IPv4 written as IPv6
 * ("::ffff:203.0.113.9") counts as the IPv4 address. Anything unparseable is returned as is.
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
 * The client's network, for the per-IP limits (`networkKey`). Shared by Auth.js's `authorize`,
 * the login and sign-up actions and the email-sending limits.
 *
 * Railway's edge *sets* `X-Real-IP` to the address it saw, replacing anything the client sent
 * (Railway staff, October 2026: "use the X-Real-IP value we set" for rate limiting). The
 * deployment checklist has a step to confirm that after the first deploy. `X-Forwarded-For` is
 * only the fallback for local development, where there is no edge. Not trusted at all:
 * `CF-Connecting-IP` (Railway passes a client's own copy through unchanged; this project's
 * Cloudflare records are DNS only, so no real Cloudflare sits in front) and `True-Client-IP`
 * (only Cloudflare Enterprise sets it, so anywhere else a client could write it).
 *
 * Don't switch to the *last* X-Forwarded-For entry: behind a proxy that is the proxy's own
 * address, shared by every user, so one person's failures would lock everyone out.
 */
export function clientIp(headers: Headers | undefined): string {
  const address =
    firstValue(headers?.get("x-real-ip")) ?? firstValue(headers?.get("x-forwarded-for"));
  return address ? networkKey(address) : "unknown";
}

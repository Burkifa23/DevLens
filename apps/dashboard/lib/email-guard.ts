/**
 * Limits on account emails (confirm, reset), so DevLens can't be used to flood someone's inbox or
 * burn the Resend quota: 3 per address and 20 per IP in a fixed 15-minute window. Every allowed
 * send counts. In memory, one server instance, like lib/login-guard.ts.
 */
export const EMAILS_PER_ADDRESS = 3;
export const EMAILS_PER_IP = 20;
export const EMAIL_WINDOW_MS = 15 * 60_000;

const sends = new Map<string, { windowStart: number; count: number }>();

function count(key: string, now: number): number {
  const entry = sends.get(key);
  if (!entry || now - entry.windowStart >= EMAIL_WINDOW_MS) {
    sends.delete(key);
    return 0;
  }
  return entry.count;
}

function record(key: string, now: number): void {
  const entry = sends.get(key) ?? { windowStart: now, count: 0 };
  entry.count += 1;
  sends.set(key, entry);
}

/**
 * Whether an email may go to `address` for a request from `ip` right now; if so, it is counted.
 * The address is trimmed and lowercased, so "You@Example.com " and "you@example.com" share a limit.
 */
export function emailAllowed(address: string, ip: string, now: number = Date.now()): boolean {
  const addressKey = `to:${address.trim().toLowerCase()}`;
  const ipKey = `ip:${ip}`;
  if (count(addressKey, now) >= EMAILS_PER_ADDRESS || count(ipKey, now) >= EMAILS_PER_IP)
    return false;
  record(addressKey, now);
  record(ipKey, now);
  if (sends.size > 10_000)
    for (const [key, entry] of sends)
      if (now - entry.windowStart >= EMAIL_WINDOW_MS) sends.delete(key);
  return true;
}

/** Clears every count (tests). */
export function resetEmailGuard(): void {
  sends.clear();
}

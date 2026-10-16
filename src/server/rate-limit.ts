/**
 * Sliding-window-ish token bucket kept per server instance.
 * Good enough to blunt abuse and double-submits; at scale swap for Upstash/Redis
 * so limits are shared across instances (same interface).
 */
type Bucket = { tokens: number; updated: number };
const buckets = new Map<string, Bucket>();
const WINDOW_MS = 60_000;

export function rateLimit(key: string, perMinute: number) {
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: perMinute, updated: now };
  const refill = ((now - b.updated) / WINDOW_MS) * perMinute;
  b.tokens = Math.min(perMinute, b.tokens + refill);
  b.updated = now;
  if (b.tokens < 1) {
    buckets.set(key, b);
    return false;
  }
  b.tokens -= 1;
  buckets.set(key, b);
  if (buckets.size > 50_000) {
    // Evict stale buckets so memory stays bounded.
    for (const [k, v] of buckets) if (now - v.updated > WINDOW_MS) buckets.delete(k);
  }
  return true;
}

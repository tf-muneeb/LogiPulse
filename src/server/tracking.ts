import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Public tracking links carry an HMAC of the order id, so order codes (which are
 * sequential) can't be enumerated to read other people's addresses or rider positions.
 */
function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ chars)");
  return s;
}

export function trackingKey(orderId: number) {
  return createHmac("sha256", secret()).update(`track:${orderId}`).digest("base64url").slice(0, 16);
}

export function verifyTrackingKey(orderId: number, key: string | null | undefined) {
  if (!key) return false;
  const expected = Buffer.from(trackingKey(orderId));
  const given = Buffer.from(key);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

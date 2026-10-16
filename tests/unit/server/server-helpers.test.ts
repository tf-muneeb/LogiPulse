/**
 * Server-only helpers. `tests/support/server-only.mjs` (loaded by `npm run test:unit`) stubs the
 * `server-only` guard the same way Next does on the server. No database access happens here.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

process.env.DATABASE_URL ??= "postgresql://unused@localhost:1/unused"; // pool is created lazily on first query
process.env.SESSION_SECRET ??= "unit-test-secret-unit-test-secret-0123456789";

type Http = typeof import("@/server/http");
type Events = typeof import("@/server/events");
type Tracking = typeof import("@/server/tracking");
let http: Http, events: Events, tracking: Tracking;
before(async () => {
  http = await import("@/server/http");
  events = await import("@/server/events");
  tracking = await import("@/server/tracking");
});

const headers = (h: Record<string, string>) => ({ headers: new Headers(h) });

describe("parseId", () => {
  it("accepts positive int4 ids", () => {
    assert.equal(http.parseId("1"), 1);
    assert.equal(http.parseId("2147483647"), 2147483647);
  });
  it("turns everything else into a 404 instead of a database error", () => {
    for (const bad of [undefined, "", "0", "-1", "1.5", "1e3", "abc", " 1", "0x10", "2147483648", "99999999999"]) {
      assert.throws(() => http.parseId(bad), (e: unknown) => e instanceof http.ApiError && e.status === 404, String(bad));
    }
  });
});

describe("clientKey (rate-limit identity)", () => {
  it("prefers the proxy's x-real-ip, else the right-most forwarded hop", () => {
    assert.equal(http.clientKey(headers({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.1.1.1" })), "9.9.9.9");
    assert.equal(http.clientKey(headers({ "x-forwarded-for": "6.6.6.6 (spoofed), 2.2.2.2" })), "2.2.2.2");
    assert.equal(http.clientKey(headers({})), "local");
  });
});

describe("isHttps", () => {
  const req = (url: string, h: Record<string, string> = {}) => ({ headers: new Headers(h), nextUrl: new URL(url) }) as never;
  it("follows the forwarded proto behind a proxy, else the URL", () => {
    assert.equal(http.isHttps(req("http://localhost:3000/", { "x-forwarded-proto": "https" })), true);
    assert.equal(http.isHttps(req("https://app.example/")), true);
    assert.equal(http.isHttps(req("http://192.168.1.20:3000/")), false);
  });
});

describe("live event visibility", () => {
  const ev = (o: Partial<import("@/server/events").LiveEvent>) =>
    ({ id: 1, type: "order.status", orderId: 1, actorId: null, customerId: "c1", riderId: "r1", data: {}, at: "", ...o }) as import("@/server/events").LiveEvent;
  it("admins see everything", () => assert.equal(events.canSee({ sub: "a", role: "admin" }, ev({})), true));
  it("customers see only their own orders", () => {
    assert.equal(events.canSee({ sub: "c1", role: "customer" }, ev({})), true);
    assert.equal(events.canSee({ sub: "c2", role: "customer" }, ev({})), false);
    assert.equal(events.canSee({ sub: "c2", role: "customer" }, ev({ type: "order.created", customerId: "c1" })), false);
  });
  it("riders see their own jobs and changes to the open pool, not other riders' jobs", () => {
    assert.equal(events.canSee({ sub: "r1", role: "rider" }, ev({})), true);
    assert.equal(events.canSee({ sub: "r2", role: "rider" }, ev({})), false);
    assert.equal(events.canSee({ sub: "r2", role: "rider" }, ev({ type: "message.created" })), false);
    for (const t of ["order.created", "order.accepted", "order.cancelled", "order.priority", "order.escalated"] as const) {
      assert.equal(events.canSee({ sub: "r2", role: "rider" }, ev({ type: t })), true, t);
    }
  });
});

describe("tracking keys", () => {
  it("are stable per order and differ across orders", () => {
    assert.equal(tracking.trackingKey(5), tracking.trackingKey(5));
    assert.notEqual(tracking.trackingKey(5), tracking.trackingKey(6));
    assert.match(tracking.trackingKey(5), /^[A-Za-z0-9_-]{16}$/);
  });
  it("verify only the exact key for that order", () => {
    const k = tracking.trackingKey(42);
    assert.equal(tracking.verifyTrackingKey(42, k), true);
    assert.equal(tracking.verifyTrackingKey(43, k), false);
    assert.equal(tracking.verifyTrackingKey(42, k.slice(0, -1)), false);
    assert.equal(tracking.verifyTrackingKey(42, `${k}x`), false);
    assert.equal(tracking.verifyTrackingKey(42, ""), false);
    assert.equal(tracking.verifyTrackingKey(42, null), false);
  });
});

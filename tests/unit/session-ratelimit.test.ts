import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { SignJWT } from "jose";
import { sessionCookieOptions, signSession, verifySession } from "@/lib/session";
import { rateLimit } from "@/server/rate-limit";

const SECRET = "unit-test-secret-unit-test-secret-0123456789";

describe("signed session", () => {
  let prev: string | undefined;
  before(() => {
    prev = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = SECRET;
  });
  after(() => {
    process.env.SESSION_SECRET = prev;
  });

  it("round-trips the user", async () => {
    const token = await signSession({ sub: "u1", role: "rider", name: "Kamran Ali" });
    assert.deepEqual(await verifySession(token), { sub: "u1", role: "rider", name: "Kamran Ali" });
  });
  it("rejects missing, garbage and tampered tokens", async () => {
    assert.equal(await verifySession(undefined), null);
    assert.equal(await verifySession("not.a.jwt"), null);
    const token = await signSession({ sub: "u1", role: "customer", name: "A" });
    const [h, p, s] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, "base64url").toString()), role: "admin" })).toString("base64url");
    assert.equal(await verifySession(`${h}.${forged}.${s}`), null);
  });
  it("rejects tokens signed with another secret, with alg none, or expired", async () => {
    const other = await new SignJWT({ role: "admin" }).setProtectedHeader({ alg: "HS256" }).setSubject("x").sign(new TextEncoder().encode("another-secret-another-secret-0123456789"));
    assert.equal(await verifySession(other), null);
    const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from('{"sub":"x","role":"admin"}').toString("base64url")}.`;
    assert.equal(await verifySession(none), null);
    const expired = await new SignJWT({ role: "admin", name: "x" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("x")
      .setIssuedAt(1)
      .setExpirationTime(2)
      .sign(new TextEncoder().encode(SECRET));
    assert.equal(await verifySession(expired), null);
  });
  it("refuses to run with a weak secret", async () => {
    process.env.SESSION_SECRET = "short";
    await assert.rejects(() => signSession({ sub: "u", role: "customer", name: "x" }));
    process.env.SESSION_SECRET = SECRET;
  });
  it("cookie is HttpOnly + Lax and Secure follows the scheme", () => {
    assert.deepEqual(sessionCookieOptions(true), { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 604800 });
    assert.equal(sessionCookieOptions(false).secure, false);
  });
});

describe("rate limiter", () => {
  it("allows the budget, then blocks, then refills over time", () => {
    let now = 1_000_000;
    const clock = mock.method(Date, "now", () => now);
    try {
      const key = `t-${Math.random()}`;
      for (let i = 0; i < 5; i++) assert.equal(rateLimit(key, 5), true, `call ${i}`);
      assert.equal(rateLimit(key, 5), false);
      now += 12_000; // one token per 12 s at 5/min
      assert.equal(rateLimit(key, 5), true);
      assert.equal(rateLimit(key, 5), false);
      now += 120_000;
      for (let i = 0; i < 5; i++) assert.equal(rateLimit(key, 5), true);
    } finally {
      clock.mock.restore();
    }
  });
  it("keeps keys independent", () => {
    const a = `a-${Math.random()}`;
    const b = `b-${Math.random()}`;
    assert.equal(rateLimit(a, 1), true);
    assert.equal(rateLimit(a, 1), false);
    assert.equal(rateLimit(b, 1), true);
  });
});

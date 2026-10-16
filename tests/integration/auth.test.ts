import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";
import { cookieFrom, freshIp, login, newUser, PASSWORD, pool, request, sql } from "./helpers";

after(() => pool.end());

describe("sign up", () => {
  it("creates a customer, signs them in and sets an HttpOnly session cookie", async () => {
    const email = `t-${randomUUID().slice(0, 8)}@test.logipulse.pk`;
    const r = await request("/api/auth/signup", { json: { name: "New Person", email, password: PASSWORD, phone: "+92 300 1112233", role: "customer" } });
    assert.equal(r.status, 200);
    assert.equal(r.body.redirect, "/customer");
    const setCookie = r.headers.get("set-cookie") ?? "";
    assert.match(setCookie, /lp_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=lax/i);
    // Plain-HTTP test server: Secure would make the browser drop the cookie (LAN / phone testing).
    assert.doesNotMatch(setCookie, /;\s*Secure/i);
    const me = await request("/api/auth/me", { cookie: cookieFrom(r.headers) });
    assert.equal(me.body.user.email, email);
    assert.equal(me.body.user.rider, null);
  });

  it("marks the cookie Secure behind HTTPS", async () => {
    const email = `t-${randomUUID().slice(0, 8)}@test.logipulse.pk`;
    const r = await request("/api/auth/signup", {
      json: { name: "Https Person", email, password: PASSWORD, phone: "+92 300 1112233", role: "customer" },
      headers: { "x-forwarded-proto": "https" },
    });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("set-cookie") ?? "", /;\s*Secure/i);
  });

  it("creates a rider profile for riders", async () => {
    const rider = await newUser("rider", { vehicle: "van", plate: "LZT-1" });
    const me = await rider("/api/auth/me");
    assert.equal(me.body.user.role, "rider");
    assert.deepEqual({ v: me.body.user.rider.vehicle, p: me.body.user.rider.plate, on: me.body.user.rider.isOnline }, { v: "van", p: "LZT-1", on: false });
  });

  it("rejects duplicate emails case-insensitively with 409", async () => {
    const u = await newUser("customer");
    const r = await request("/api/auth/signup", { json: { name: "Dupe", email: u.email.toUpperCase(), password: PASSWORD, phone: "+92 300 1112233", role: "customer" } });
    assert.equal(r.status, 409);
  });

  it("concurrent sign-ups with one email: exactly one succeeds, the rest get 409 (never 500)", async () => {
    const email = `race-${randomUUID().slice(0, 8)}@test.logipulse.pk`;
    const statuses = await Promise.all(
      Array.from({ length: 6 }, () => request("/api/auth/signup", { json: { name: "Race", email, password: PASSWORD, phone: "+92 300 1112233", role: "customer" } }).then((r) => r.status)),
    );
    assert.deepEqual(statuses.sort(), [200, 409, 409, 409, 409, 409]);
  });

  it("validates input with field-level 422s", async () => {
    const base = { name: "Valid Name", email: `v-${randomUUID().slice(0, 8)}@x.pk`, password: PASSWORD, phone: "+92 300 1112233", role: "customer" };
    for (const [patch, field] of [
      [{ password: "short" }, "password"],
      [{ email: "not-an-email" }, "email"],
      [{ phone: "123" }, "phone"],
      [{ name: "A" }, "name"],
      [{ role: "admin" }, "role"],
    ] as const) {
      const r = await request("/api/auth/signup", { json: { ...base, ...patch } });
      assert.equal(r.status, 422, JSON.stringify(patch));
      assert.equal(r.body.error.details[0].path[0], field);
    }
  });

  it("rejects malformed JSON with 400", async () => {
    const r = await request("/api/auth/signup", { body: "{not json", headers: { "content-type": "application/json" } });
    assert.equal(r.status, 400);
  });
});

describe("sign in", () => {
  it("works for every demo role and returns the right home", async () => {
    for (const [email, home] of [
      ["customer@logipulse.pk", "/customer"],
      ["rider@logipulse.pk", "/rider"],
      ["admin@logipulse.pk", "/admin"],
    ]) {
      const r = await request("/api/auth/login", { json: { email, password: PASSWORD } });
      assert.equal(r.status, 200, email);
      assert.equal(r.body.redirect, home);
    }
  });
  it("is case-insensitive on email", async () => {
    assert.equal((await request("/api/auth/login", { json: { email: "  Customer@LogiPulse.PK ", password: PASSWORD } })).status, 200);
  });
  it("gives the same 401 for a wrong password and an unknown email", async () => {
    const a = await request("/api/auth/login", { json: { email: "customer@logipulse.pk", password: "wrong-password" } });
    const b = await request("/api/auth/login", { json: { email: "nobody@logipulse.pk", password: "wrong-password" } });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.error.message, b.body.error.message);
  });
  it("blocks suspended accounts with 403", async () => {
    const u = await newUser("customer");
    await sql("update users set status = 'suspended' where id = $1", [u.id]);
    assert.equal((await request("/api/auth/login", { json: { email: u.email, password: PASSWORD } })).status, 403);
  });
  it("rate-limits password guessing from one address", async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 24; i++) statuses.push((await request("/api/auth/login", { ip, json: { email: "customer@logipulse.pk", password: `guess-${i}` } })).status);
    assert.ok(statuses.slice(0, 20).every((s) => s === 401), statuses.join(","));
    // The bucket refills continuously (20/min), so how many of the extra attempts are refused
    // depends on how long the run took — against a remote database each attempt is slower and
    // more tokens refill. What must hold is that guessing is throttled at all, and that nothing
    // ever succeeds.
    assert.ok(statuses.slice(20).some((s) => s === 429), statuses.join(","));
    assert.ok(statuses.every((s) => s === 401 || s === 429), statuses.join(","));
  });
});

describe("session", () => {
  it("rejects requests without, or with a forged, cookie", async () => {
    assert.equal((await request("/api/auth/me")).status, 401);
    assert.equal((await request("/api/orders")).status, 401);
    const c = await login("customer@logipulse.pk");
    const [name, token] = c.cookie.split("=");
    const [h, p, s] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, "base64url").toString()), role: "admin" })).toString("base64url");
    assert.equal((await request("/api/admin/overview", { cookie: `${name}=${h}.${forged}.${s}` })).status, 401);
  });

  it("logout clears the cookie", async () => {
    const c = await login("customer@logipulse.pk");
    const r = await c("/api/auth/logout", { method: "POST" });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("set-cookie") ?? "", /lp_session=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });

  it("a session whose account was deleted (e.g. after a re-seed) is cleared instead of looping", async () => {
    const u = await newUser("customer");
    await sql("delete from users where id = $1", [u.id]);
    const me = await u("/api/auth/me");
    assert.equal(me.status, 401);
    assert.match(me.headers.get("set-cookie") ?? "", /lp_session=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });
});

describe("page guard (proxy)", () => {
  it("sends anonymous visitors to sign-in and remembers where they were going", async () => {
    const r = await request("/customer/new");
    assert.equal(r.status, 307);
    assert.equal(new URL(r.headers.get("location")!, "http://x").pathname, "/login");
    assert.equal(new URL(r.headers.get("location")!, "http://x").searchParams.get("next"), "/customer/new");
  });
  it("keeps each role in its own dashboard", async () => {
    const c = await login("customer@logipulse.pk");
    for (const p of ["/admin", "/admin/orders", "/rider", "/rider/jobs/1"]) {
      const r = await request(p, { cookie: c.cookie });
      assert.equal(r.status, 307, p);
      assert.equal(new URL(r.headers.get("location")!, "http://x").pathname, "/customer");
    }
  });
  it("skips the sign-in screen when already signed in", async () => {
    const a = await login("admin@logipulse.pk");
    for (const p of ["/", "/login", "/signup"]) {
      const r = await request(p, { cookie: a.cookie });
      assert.equal(new URL(r.headers.get("location")!, "http://x").pathname, "/admin", p);
    }
  });
  it("serves public pages to anyone", async () => {
    for (const p of ["/login", "/signup", "/track/LP-1001"]) assert.equal((await request(p)).status, 200, p);
  });
});

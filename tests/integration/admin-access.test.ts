import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { type Client, createOrder, login, newUser, onlineRider, orderPayload, pool, request, SADDAR, sql } from "./helpers";

let customer: Client;
let rider: Client;
let admin: Client;
before(async () => {
  [customer, rider, admin] = await Promise.all([newUser("customer"), newUser("rider"), login("admin@logipulse.pk")]);
});
after(() => pool.end());

describe("authorization matrix", () => {
  // [method, path, body?] → expected status for anonymous / customer / rider / admin.
  // 2xx where allowed; 401 anonymous; 403 wrong role. Bodies are valid so only the role decides.
  const ID = "__ID__";
  /** Per row: method, path, body, and the status each of [anon, customer, rider, admin] must get.
   *  A list means any of those statuses is acceptable for that caller. */
  type Expect = number | number[];
  const matrix: [string, string, unknown, [Expect, Expect, Expect, Expect]][] = [
    ["GET", "/api/admin/overview", undefined, [401, 403, 403, 200]],
    ["GET", "/api/admin/feed", undefined, [401, 403, 403, 200]],
    ["GET", "/api/admin/riders", undefined, [401, 403, 403, 200]],
    ["GET", "/api/admin/customers", undefined, [401, 403, 403, 200]],
    ["POST", "/api/admin/simulate", { count: 61, mix: { NORMAL: 1, HIGH: 0, URGENT: 0 } }, [401, 403, 403, 422]],
    ["PATCH", "/api/admin/users/00000000-0000-4000-8000-000000000000", { status: "active" }, [401, 403, 403, 404]],
    ["GET", "/api/orders", undefined, [401, 200, 200, 200]],
    ["POST", "/api/quote", { pickup: SADDAR, drop: { lat: 24.8138, lng: 67.03 }, packageSize: "S", priority: "NORMAL" }, [401, 200, 403, 403]],
    ["GET", "/api/orders/nearby?lat=24.85&lng=67.02", undefined, [401, 403, 200, 200]],
    ["PATCH", `/api/orders/${ID}/priority`, { priority: "HIGH" }, [401, 403, 403, 200]],
    ["POST", `/api/orders/${ID}/assign`, { riderId: "00000000-0000-4000-8000-000000000000" }, [401, 403, 403, 404]],
    ["POST", `/api/orders/${ID}/release`, undefined, [401, 403, 409, 403]],
    ["PUT", "/api/rider/online", { isOnline: false }, [401, 403, 200, 403]],
    ["PUT", "/api/rider/location", { lat: 24.85, lng: 67.02 }, [401, 403, 200, 403]],
    ["GET", "/api/rider/me", undefined, [401, 403, 200, 403]],
    ["GET", "/api/unread", undefined, [401, 200, 200, 403]],
    // Signed-in only. What a signed-in caller then gets depends on the deployment: 400 with no
    // Google key, 200 with one, 503 when Maps itself is unavailable. All three are correct
    // behaviour; what matters here is that an anonymous caller is turned away.
    ["GET", "/api/places/autocomplete?q=saddar", undefined, [401, [400, 200, 503], [400, 200, 503], [400, 200, 503]]],
    ["GET", "/api/health", undefined, [200, 200, 200, 200]],
    ["GET", "/api/public/pulse", undefined, [200, 200, 200, 200]],
  ];

  it("every endpoint enforces its roles", async () => {
    const id = await createOrder(customer);
    const who = [undefined, customer, rider, admin];
    const failures: string[] = [];
    for (const [method, rawPath, body, expected] of matrix) {
      const path = rawPath.replace(ID, String(id));
      for (let i = 0; i < who.length; i++) {
        const c = who[i];
        const init = { method, ...(body !== undefined ? { json: body } : {}) };
        const r = c ? await c(path, init) : await request(path, init);
        const want = expected[i];
        const ok = Array.isArray(want) ? want.includes(r.status) : r.status === want;
        if (!ok) failures.push(`${method} ${rawPath} as ${["anon", "customer", "rider", "admin"][i]}: ${r.status} (expected ${Array.isArray(want) ? want.join("|") : want})`);
      }
    }
    assert.deepEqual(failures, []);
  });
});

describe("operations dashboard data", () => {
  it("overview has live counters, SLA radar and capped map pins", async () => {
    const o = (await admin("/api/admin/overview")).body;
    for (const p of ["NORMAL", "HIGH", "URGENT"]) {
      assert.equal(typeof o.priorityPending[p], "number");
      assert.ok(o.priorityOpen[p] >= o.priorityPending[p]);
    }
    assert.ok(o.pins.length <= 300);
    assert.ok(o.sla.length <= 8 && o.sla.every((s: { state: string }) => s.state !== "ok"));
    assert.ok(o.surge.surge >= 1);
    const sum = Object.values(o.statusCounts as Record<string, number>).reduce((a, b) => a + b, 0);
    const [{ n }] = await sql<{ n: number }>("select count(*)::int n from orders");
    assert.equal(sum, n, "status counts add up to every order");
  });

  it("orders list filters, searches by code and paginates", async () => {
    const id = await createOrder(customer, { priority: "URGENT", recipientName: "Zzyzx Searchable" });
    const code = `LP-${1000 + id}`;
    for (const q of [code, String(1000 + id), "zzyzx"]) {
      const r = await admin(`/api/orders?q=${encodeURIComponent(q)}`);
      assert.ok(r.body.items.some((o: { id: number }) => o.id === id), q);
    }
    const urgentOpen = (await admin("/api/orders?status=OPEN&priority=URGENT&pageSize=100")).body.items as { status: string; priority: string }[];
    assert.ok(urgentOpen.every((o) => o.priority === "URGENT" && ["PENDING", "ACCEPTED", "PICKED_UP", "IN_TRANSIT"].includes(o.status)));
    const p1 = (await admin("/api/orders?pageSize=5&page=1")).body;
    const p2 = (await admin("/api/orders?pageSize=5&page=2")).body;
    assert.equal(p1.items.length, 5);
    assert.ok(!p2.items.some((o: { id: number }) => p1.items.some((x: { id: number }) => x.id === o.id)), "pages don't overlap");
    assert.equal((await admin("/api/orders?q=%25%25%25")).status, 200, "LIKE wildcards are literal");
    assert.equal((await admin("/api/orders?status=NOPE")).status, 422);
  });

  it("feed, riders and customers lists load", async () => {
    const feed = (await admin("/api/admin/feed")).body.items;
    assert.ok(feed.length > 0 && feed.every((e: { type: string }) => e.type !== "message.created"), "chat is private, not in the feed");
    const riders = (await admin("/api/admin/riders")).body.items;
    assert.ok(riders.some((r: { id: string }) => r.id === rider.id));
    const customers = (await admin("/api/admin/customers")).body.items;
    assert.ok(customers.some((c: { id: string }) => c.id === customer.id));
  });

  it("peak simulator books real orders through the normal pipeline", async () => {
    const before = (await sql<{ n: number }>("select count(*)::int n from orders"))[0].n;
    const r = await admin("/api/admin/simulate", { json: { count: 6, mix: { NORMAL: 0, HIGH: 0, URGENT: 1 }, area: "Saddar" } });
    assert.equal(r.status, 200);
    assert.equal(r.body.created, 6);
    const after = (await sql<{ n: number }>("select count(*)::int n from orders"))[0].n;
    assert.equal(after - before, 6);
    const made = await sql<{ priority: string; status: string }>("select priority, status from orders order by id desc limit 6");
    assert.ok(made.every((o) => o.priority === "URGENT" && o.status === "PENDING"));
    assert.equal((await admin("/api/admin/simulate", { json: { count: 0, mix: { NORMAL: 1, HIGH: 0, URGENT: 0 } } })).status, 422);
  });
});

describe("account suspension", () => {
  it("takes a rider offline immediately and blocks going online, accepting and signing in", async () => {
    const r = await onlineRider();
    const res = await admin(`/api/admin/users/${r.id}`, { method: "PATCH", json: { status: "suspended" } });
    assert.deepEqual(res.body, { id: r.id, status: "suspended" });
    assert.equal((await r("/api/auth/me")).body.user.rider.isOnline, false);
    assert.equal((await r("/api/rider/online", { method: "PUT", json: { isOnline: true } })).status, 403);
    const id = await createOrder(customer);
    assert.equal((await r(`/api/orders/${id}/accept`, { method: "POST" })).status, 403);
    assert.equal((await request("/api/auth/login", { json: { email: r.email, password: "demo1234" } })).status, 403);
    const ev = await sql<{ data: { suspended?: boolean } }>("select data from order_events where type = 'rider.online' and rider_id = $1 order by id desc limit 1", [r.id]);
    assert.equal(ev[0]?.data.suspended, true, "rider's open dashboard is told right away");

    assert.equal((await admin(`/api/admin/users/${r.id}`, { method: "PATCH", json: { status: "active" } })).status, 200);
    assert.equal((await r("/api/rider/online", { method: "PUT", json: { isOnline: true } })).status, 200);
  });

  it("protects admins and validates input", async () => {
    const [{ id: adminId }] = await sql<{ id: string }>("select id from users where email = 'admin@logipulse.pk'");
    assert.equal((await admin(`/api/admin/users/${adminId}`, { method: "PATCH", json: { status: "suspended" } })).status, 400, "can't suspend yourself");
    assert.equal((await admin(`/api/admin/users/not-a-uuid`, { method: "PATCH", json: { status: "suspended" } })).status, 404);
    assert.equal((await admin(`/api/admin/users/${customer.id}`, { method: "PATCH", json: { status: "banned" } })).status, 422);
  });
});

describe("misc endpoints", () => {
  it("rider location and online toggles validate input", async () => {
    assert.equal((await rider("/api/rider/location", { method: "PUT", json: { lat: 200, lng: 0 } })).status, 422);
    assert.equal((await rider("/api/rider/online", { method: "PUT", json: { isOnline: "yes" } })).status, 422);
  });
  it("route proxy validates coordinates before calling Google", async () => {
    assert.equal((await request("/api/route?fromLat=999&fromLng=0&toLat=0&toLng=0")).status, 422);
    assert.equal((await request("/api/route?fromLat=a&fromLng=0&toLat=0&toLng=0")).status, 422);
  });
  it("public pulse never exposes exact rider positions", async () => {
    const p = (await request("/api/public/pulse")).body;
    for (const r of p.riders as { lat: number; lng: number }[]) {
      assert.equal(Math.round(r.lat * 1000) / 1000, r.lat);
      assert.equal(Math.round(r.lng * 1000) / 1000, r.lng);
    }
  });
  it("every error response has the same JSON shape", async () => {
    for (const r of [
      await request("/api/orders"),
      await customer("/api/admin/overview"),
      await customer("/api/orders", { json: orderPayload({ weightKg: -1 }) }),
      await customer("/api/orders/abc"),
    ]) {
      assert.equal(typeof r.body.error.code, "string");
      assert.equal(typeof r.body.error.message, "string");
    }
  });
});

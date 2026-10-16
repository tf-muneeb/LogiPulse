import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  approveRider,
  type Client,
  CLIFTON,
  createOrder,
  driveTo,
  login,
  newUser,
  onlineRider,
  orderPayload,
  otpOf,
  pool,
  request,
  SADDAR,
  sql,
  statusOf,
} from "./helpers";

let customer: Client;
let admin: Client;
before(async () => {
  admin = await login("admin@logipulse.pk");
});
// A fresh customer per test keeps each test inside the booking rate limit and the 10-waiting cap.
beforeEach(async () => {
  customer = await newUser("customer");
});
after(() => pool.end());

describe("booking", () => {
  it("creates a PENDING order with a server-computed fare and a 4-digit code", async () => {
    const id = await createOrder(customer, { priority: "HIGH", packageSize: "M" });
    const r = await customer(`/api/orders/${id}`);
    assert.equal(r.status, 200);
    const o = r.body.order;
    assert.equal(o.status, "PENDING");
    assert.equal(o.priority, "HIGH");
    assert.match(o.otp, /^\d{4}$/);
    assert.ok(o.fare >= 180 && o.fare % 10 === 0);
    assert.ok(Math.abs(o.distanceKm - 4.69) < 0.05);
    assert.equal(o.timeline[0].type, "order.created");
  });

  it("ignores a client-sent fare, status or rider", async () => {
    const id = await createOrder(customer, { fare: 1, status: "DELIVERED", riderId: customer.id });
    const [row] = await sql<{ fare: string; status: string; rider_id: string | null }>("select fare, status, rider_id from orders where id = $1", [id]);
    assert.ok(Number(row.fare) >= 180);
    assert.equal(row.status, "PENDING");
    assert.equal(row.rider_id, null);
  });

  it("is idempotent per Idempotency-Key (double tap, retry)", async () => {
    const key = randomUUID();
    const [a, b] = await Promise.all([
      customer("/api/orders", { json: orderPayload(), headers: { "idempotency-key": key } }),
      customer("/api/orders", { json: orderPayload(), headers: { "idempotency-key": key } }),
    ]);
    const c = await customer("/api/orders", { json: orderPayload(), headers: { "idempotency-key": key } });
    assert.equal(c.status, 200);
    assert.equal(c.body.replayed, true);
    const ids = new Set([a, b, c].filter((r) => r.status === 200).map((r) => r.body.id));
    assert.equal(ids.size, 1, "one order for one key");
  });

  it("rejects bad bookings with clear errors", async () => {
    const cases: [Record<string, unknown>, number][] = [
      [{ drop: SADDAR }, 400], // same place
      [{ drop: { address: "Lahore", lat: 31.52, lng: 74.35 } }, 400], // outside service area
      [{ pickup: { ...SADDAR, lat: 95 } }, 422],
      [{ weightKg: 0 }, 422],
      [{ weightKg: 999 }, 422],
      [{ recipientPhone: "abc" }, 422],
      [{ recipientName: "A" }, 422],
      [{ notes: "x".repeat(401) }, 422],
      [{ priority: "SUPER" }, 422],
      [{ packageSize: "XXL" }, 422],
    ];
    for (const [patch, status] of cases) {
      const r = await customer("/api/orders", { json: orderPayload(patch) });
      assert.equal(r.status, status, JSON.stringify(patch));
      assert.ok(r.body.error.message, "has a message");
    }
    assert.equal((await customer("/api/orders", { body: "nope", headers: { "content-type": "application/json" } })).status, 400);
  });

  it("caps a customer at 10 orders waiting for a rider", async () => {
    const c = await newUser("customer");
    for (let i = 0; i < 10; i++) await createOrder(c);
    const r = await c("/api/orders", { json: orderPayload() });
    assert.equal(r.status, 409);
  });

  it("only customers can book", async () => {
    const rider = await newUser("rider");
    assert.equal((await rider("/api/orders", { json: orderPayload() })).status, 403);
    assert.equal((await admin("/api/orders", { json: orderPayload() })).status, 403);
  });

  it("refuses bookings from a suspended account even with a live session", async () => {
    const c = await newUser("customer");
    await sql("update users set status = 'suspended' where id = $1", [c.id]);
    assert.equal((await c("/api/orders", { json: orderPayload() })).status, 403);
  });

  it("quotes every priority, cheapest first, and reports demand", async () => {
    const r = await customer("/api/quote", { json: { pickup: SADDAR, drop: CLIFTON, packageSize: "S", priority: "HIGH" } });
    assert.equal(r.status, 200);
    assert.ok(r.body.options.NORMAL < r.body.options.HIGH && r.body.options.HIGH < r.body.options.URGENT);
    assert.equal(r.body.fare, r.body.options.HIGH);
    assert.ok(r.body.surge >= 1 && r.body.surge <= 1.8);
    assert.equal(typeof r.body.demand.onlineRiders, "number");
  });
});

describe("delivery lifecycle", () => {
  it("runs PENDING → ACCEPTED → PICKED_UP → IN_TRANSIT → DELIVERED with timestamps and events", async () => {
    const id = await createOrder(customer);
    const rider = await driveTo(id, "DELIVERED");
    const o = (await customer(`/api/orders/${id}`)).body.order;
    assert.equal(o.status, "DELIVERED");
    for (const k of ["accepted", "pickedUp", "inTransit", "delivered"]) assert.ok(o.timestamps[k], k);
    const types = o.timeline.map((e: { type: string }) => e.type);
    assert.deepEqual(types, ["order.created", "order.accepted", "order.status", "order.status", "order.status"]);
    const me = await rider("/api/auth/me");
    assert.equal(me.body.user.rider.completedCount, 1);
    const earn = await rider("/api/rider/me");
    assert.equal(earn.body.earnings.totalCount, 1);
    assert.equal(earn.body.earnings.total, o.fare * 0.8);
  });

  it("never skips or repeats a step", async () => {
    const id = await createOrder(customer);
    const rider = await driveTo(id, "ACCEPTED");
    assert.equal((await rider(`/api/orders/${id}/status`, { json: { to: "IN_TRANSIT" } })).status, 409);
    assert.equal((await rider(`/api/orders/${id}/status`, { json: { to: "DELIVERED", otp: await otpOf(id) } })).status, 409);
    const [a, b] = await Promise.all([
      rider(`/api/orders/${id}/status`, { json: { to: "PICKED_UP" } }),
      rider(`/api/orders/${id}/status`, { json: { to: "PICKED_UP" } }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    assert.equal(await statusOf(id), "PICKED_UP");
  });

  it("two riders accepting at once: exactly one wins", async () => {
    const id = await createOrder(customer);
    const riders = await Promise.all([onlineRider(), onlineRider(), onlineRider()]);
    const res = await Promise.all(riders.map((r) => r(`/api/orders/${id}/accept`, { method: "POST" })));
    assert.deepEqual(res.map((r) => r.status).sort(), [200, 409, 409]);
    assert.match(res.find((r) => r.status === 409)!.body.error.message, /already accepted|no longer available/);
    const loser = riders[res.findIndex((r) => r.status === 409)];
    assert.equal((await loser(`/api/orders/${id}/status`, { json: { to: "PICKED_UP" } })).status, 404);
  });

  it("a rider can never hold more than 3 active jobs, even with simultaneous accepts", async () => {
    const rider = await onlineRider();
    const ids = await Promise.all(Array.from({ length: 6 }, () => createOrder(customer)));
    const res = await Promise.all(ids.map((id) => rider(`/api/orders/${id}/accept`, { method: "POST" })));
    assert.equal(res.filter((r) => r.status === 200).length, 3, res.map((r) => r.status).join(","));
    const [{ n }] = await sql<{ n: number }>("select count(*)::int n from orders where rider_id = $1 and status in ('ACCEPTED','PICKED_UP','IN_TRANSIT')", [rider.id]);
    assert.equal(n, 3);
  });

  it("offline riders can't accept", async () => {
    // Approved, so this tests the online rule rather than the approval rule.
    const rider = await newUser("rider");
    await approveRider(rider.id);
    const id = await createOrder(customer);
    const r = await rider(`/api/orders/${id}/accept`, { method: "POST" });
    assert.equal(r.status, 409);
    assert.match(r.body.error.message, /online/i);
  });

  it("delivery needs the recipient's code, and guessing it is throttled", async () => {
    const id = await createOrder(customer);
    const rider = await driveTo(id, "IN_TRANSIT");
    assert.equal((await rider(`/api/orders/${id}/status`, { json: { to: "DELIVERED" } })).status, 400);
    const otp = await otpOf(id);
    const wrong = (i: number) => String((Number(otp) + 1 + i) % 10000).padStart(4, "0");
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await rider(`/api/orders/${id}/status`, { json: { to: "DELIVERED", otp: wrong(i) } })).status);
    assert.deepEqual(statuses, [400, 400, 400, 400]);
    // Attempt 5 is the right code: still within budget.
    // A fresh order shows the lockout after 5 tries.
    assert.equal((await rider(`/api/orders/${id}/status`, { json: { to: "DELIVERED", otp } })).status, 200);

    const id2 = await createOrder(customer);
    const r2 = await driveTo(id2, "IN_TRANSIT");
    const otp2 = await otpOf(id2);
    const s2: number[] = [];
    for (let i = 0; i < 7; i++) s2.push((await r2(`/api/orders/${id2}/status`, { json: { to: "DELIVERED", otp: String((Number(otp2) + 1 + i) % 10000).padStart(4, "0") } })).status);
    assert.deepEqual(s2, [400, 400, 400, 400, 400, 429, 429]);
    assert.equal((await r2(`/api/orders/${id2}/status`, { json: { to: "DELIVERED", otp: otp2 } })).status, 429, "locked even for the right code");
    assert.equal(await statusOf(id2), "IN_TRANSIT");
  });
});

describe("cancel and release", () => {
  it("customer cancels before pickup; twice is a 409", async () => {
    const id = await createOrder(customer);
    assert.equal((await customer(`/api/orders/${id}/cancel`, { json: { reason: "Changed plans" } })).status, 200);
    const o = (await customer(`/api/orders/${id}`)).body.order;
    assert.equal(o.status, "CANCELLED");
    assert.equal(o.cancelReason, "Changed plans");
    assert.equal((await customer(`/api/orders/${id}/cancel`, { json: {} })).status, 409);
  });

  it("customer can cancel an accepted order; the rider then can't move it", async () => {
    const id = await createOrder(customer);
    const rider = await driveTo(id, "ACCEPTED");
    assert.equal((await customer(`/api/orders/${id}/cancel`, { json: {} })).status, 200);
    assert.equal((await rider(`/api/orders/${id}/status`, { json: { to: "PICKED_UP" } })).status, 409);
  });

  it("customer can't cancel after pickup; operations can", async () => {
    const id = await createOrder(customer);
    await driveTo(id, "IN_TRANSIT");
    assert.equal((await customer(`/api/orders/${id}/cancel`, { json: {} })).status, 409);
    assert.equal((await admin(`/api/orders/${id}/cancel`, { json: {} })).status, 200);
    assert.equal((await admin(`/api/orders/${id}/cancel`, { json: {} })).status, 409);
  });

  it("riders and other customers can't cancel", async () => {
    const id = await createOrder(customer);
    const other = await newUser("customer");
    const rider = await newUser("rider");
    assert.equal((await rider(`/api/orders/${id}/cancel`, { json: {} })).status, 403);
    assert.equal((await other(`/api/orders/${id}/cancel`, { json: {} })).status, 404);
    assert.equal(await statusOf(id), "PENDING");
  });

  it("rider can release before pickup: the order goes back to the pool", async () => {
    const id = await createOrder(customer);
    const rider = await driveTo(id, "ACCEPTED");
    const other = await onlineRider();
    assert.equal((await other(`/api/orders/${id}/release`, { method: "POST" })).status, 409);
    assert.equal((await rider(`/api/orders/${id}/release`, { method: "POST" })).status, 200);
    const [row] = await sql<{ status: string; rider_id: string | null }>("select status, rider_id from orders where id = $1", [id]);
    assert.deepEqual(row, { status: "PENDING", rider_id: null });
    const near = await other(`/api/orders/nearby?lat=${SADDAR.lat}&lng=${SADDAR.lng}&radius=3&sort=nearest&limit=100`);
    assert.ok(near.body.items.some((o: { id: number }) => o.id === id));
    assert.equal((await other(`/api/orders/${id}/accept`, { method: "POST" })).status, 200);
  });

  it("can't release after pickup", async () => {
    const id = await createOrder(customer);
    const rider = await driveTo(id, "PICKED_UP");
    assert.equal((await rider(`/api/orders/${id}/release`, { method: "POST" })).status, 409);
  });
});

describe("smart nearby pickup", () => {
  it("returns real distances inside the radius, sorted as asked", async () => {
    const rider = await onlineRider();
    const q = (sort: string, extra = "") => rider(`/api/orders/nearby?lat=${SADDAR.lat}&lng=${SADDAR.lng}&radius=6&sort=${sort}&limit=100${extra}`);
    const nearest = (await q("nearest")).body.items as { pickupDistanceKm: number; priority: string; score: { total: number } }[];
    assert.ok(nearest.length > 0);
    assert.ok(nearest.every((o) => o.pickupDistanceKm <= 6));
    assert.ok(nearest.every((o, i) => i === 0 || nearest[i - 1].pickupDistanceKm <= o.pickupDistanceKm));
    const rank = { URGENT: 0, HIGH: 1, NORMAL: 2 } as Record<string, number>;
    const prio = (await q("priority")).body.items as typeof nearest;
    assert.ok(prio.every((o, i) => i === 0 || rank[prio[i - 1].priority] <= rank[o.priority]));
    const smart = (await q("smart")).body.items as typeof nearest;
    assert.ok(smart.every((o, i) => i === 0 || smart[i - 1].score.total >= o.score.total));
    const urgentOnly = (await q("nearest", "&priority=URGENT")).body.items as typeof nearest;
    assert.ok(urgentOnly.every((o) => o.priority === "URGENT"));
  });

  it("riders browsing the pool never see codes or phone numbers", async () => {
    const id = await createOrder(customer, { recipientPhone: "+92 300 9998877" });
    const rider = await onlineRider();
    const near = await rider(`/api/orders/nearby?lat=${SADDAR.lat}&lng=${SADDAR.lng}&radius=2&sort=nearest&limit=100`);
    const o = near.body.items.find((x: { id: number }) => x.id === id);
    assert.ok(o, "order is in the pool");
    assert.equal(o.otp, null);
    assert.equal(o.trackingKey, null);
    assert.equal(o.recipient.phone, null);
    assert.equal(o.customer.phone, null);
    const preview = (await rider(`/api/orders/${id}`)).body.order;
    assert.equal(preview.recipient.phone, null);
    assert.equal(preview.otp, null);
    // Once it's their job, they get the recipient's number (but still never the code).
    await rider(`/api/orders/${id}/accept`, { method: "POST" });
    const mine = (await rider(`/api/orders/${id}`)).body.order;
    assert.equal(mine.recipient.phone, "+92 300 9998877");
    assert.equal(mine.otp, null);
  });

  it("validates the search", async () => {
    const rider = await newUser("rider");
    for (const qs of ["lat=100&lng=67", "lat=24&lng=67&radius=0", "lat=24&lng=67&sort=random", "lng=67"]) {
      assert.equal((await rider(`/api/orders/nearby?${qs}`)).status, 422, qs);
    }
    assert.equal((await customer(`/api/orders/nearby?lat=24&lng=67`)).status, 403);
  });
});

describe("who can see what", () => {
  it("customers only see their own orders", async () => {
    const id = await createOrder(customer);
    const other = await newUser("customer");
    assert.equal((await other(`/api/orders/${id}`)).status, 404);
    const mine = (await other("/api/orders")).body.items as { id: number }[];
    assert.ok(!mine.some((o) => o.id === id));
  });

  it("riders can preview open requests but not other riders' jobs", async () => {
    const id = await createOrder(customer);
    await driveTo(id, "ACCEPTED");
    const outsider = await newUser("rider");
    assert.equal((await outsider(`/api/orders/${id}`)).status, 404);
  });

  it("customers see their code and tracking key; operations see everything", async () => {
    const id = await createOrder(customer);
    const mine = (await customer(`/api/orders/${id}`)).body.order;
    assert.match(mine.trackingKey, /^[\w-]{16}$/);
    const adm = (await admin(`/api/orders/${id}`)).body.order;
    assert.equal(adm.otp, mine.otp);
    assert.equal(adm.recipient.phone, mine.recipient.phone);
  });

  it("malformed ids are 404s, never server errors", async () => {
    const rider = await onlineRider();
    for (const id of ["abc", "1.5", "-3", "0", "99999999999", "1e3", "%20"]) {
      assert.equal((await customer(`/api/orders/${id}`)).status, 404, `GET ${id}`);
      assert.equal((await customer(`/api/orders/${id}/messages`)).status, 404, `messages ${id}`);
      assert.equal((await customer(`/api/orders/${id}/cancel`, { json: {} })).status, 404, `cancel ${id}`);
      assert.equal((await rider(`/api/orders/${id}/accept`, { method: "POST" })).status, 404, `accept ${id}`);
      assert.equal((await rider(`/api/orders/${id}/status`, { json: { to: "PICKED_UP" } })).status, 404, `status ${id}`);
      assert.equal((await rider(`/api/orders/${id}/release`, { method: "POST" })).status, 404, `release ${id}`);
      assert.equal((await admin(`/api/orders/${id}/priority`, { method: "PATCH", json: { priority: "HIGH" } })).status, 404, `priority ${id}`);
    }
    assert.equal((await customer(`/api/orders/999999/cancel`, { json: {} })).status, 404);
  });
});

describe("operations controls", () => {
  it("changes priority on open orders only", async () => {
    const id = await createOrder(customer);
    const r = await admin(`/api/orders/${id}/priority`, { method: "PATCH", json: { priority: "URGENT" } });
    assert.deepEqual(r.body, { ok: true, priority: "URGENT" });
    const ev = await sql<{ type: string }>("select type from order_events where order_id = $1 and type = 'order.priority'", [id]);
    assert.equal(ev.length, 1);
    await driveTo(id, "DELIVERED");
    assert.equal((await admin(`/api/orders/${id}/priority`, { method: "PATCH", json: { priority: "NORMAL" } })).status, 409);
    assert.equal((await customer(`/api/orders/${id}/priority`, { method: "PATCH", json: { priority: "NORMAL" } })).status, 403);
  });

  it("assigns a rider manually, respecting the job cap", async () => {
    const rider = await onlineRider();
    const ids = await Promise.all(Array.from({ length: 4 }, () => createOrder(customer)));
    for (const id of ids.slice(0, 3)) assert.equal((await admin(`/api/orders/${id}/assign`, { json: { riderId: rider.id } })).status, 200);
    const full = await admin(`/api/orders/${ids[3]}/assign`, { json: { riderId: rider.id } });
    assert.equal(full.status, 409);
    assert.equal((await admin(`/api/orders/${ids[3]}/assign`, { json: { riderId: "not-a-uuid" } })).status, 422);
    assert.equal((await admin(`/api/orders/${ids[3]}/assign`, { json: { riderId: customer.id } })).status, 404);
  });

  it("escalates waiting requests: NORMAL → HIGH after 12 min, HIGH → URGENT after 20 min", async () => {
    const id = await createOrder(customer);
    await sql("update orders set created_at = now() - interval '13 minutes' where id = $1", [id]);
    let r = await request("/api/cron/escalate");
    assert.equal(r.status, 200);
    assert.equal((await sql<{ priority: string }>("select priority from orders where id = $1", [id]))[0].priority, "HIGH");
    // A just-escalated order is not bumped again in the same pass.
    await sql("update orders set created_at = now() - interval '21 minutes' where id = $1", [id]);
    r = await request("/api/cron/escalate");
    assert.equal((await sql<{ priority: string }>("select priority from orders where id = $1", [id]))[0].priority, "HIGH");
    await sql("update orders set escalated_at = now() - interval '6 minutes' where id = $1", [id]);
    r = await request("/api/cron/escalate");
    assert.equal((await sql<{ priority: string }>("select priority from orders where id = $1", [id]))[0].priority, "URGENT");
    const ev = await sql<{ data: { from: string; priority: string } }>("select data from order_events where order_id = $1 and type = 'order.escalated' order by id", [id]);
    assert.deepEqual(ev.map((e) => `${e.data.from}>${e.data.priority}`), ["NORMAL>HIGH", "HIGH>URGENT"]);
  });

  it("never escalates orders that already have a rider", async () => {
    const id = await createOrder(customer);
    await driveTo(id, "ACCEPTED");
    await sql("update orders set created_at = now() - interval '40 minutes' where id = $1", [id]);
    await request("/api/cron/escalate");
    assert.equal((await sql<{ priority: string }>("select priority from orders where id = $1", [id]))[0].priority, "NORMAL");
  });
});

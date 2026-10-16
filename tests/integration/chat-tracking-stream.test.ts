import assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";
import { BASE, type Client, createOrder, driveTo, login, newUser, onlineRider, pool, request, sleep, sql } from "./helpers";

let customer: Client;
beforeEach(async () => {
  customer = await newUser("customer");
});
after(() => pool.end());

describe("chat", () => {
  it("opens only once a rider accepts, and only between those two", async () => {
    const id = await createOrder(customer);
    const early = await customer(`/api/orders/${id}/messages`, { json: { body: "hello?" } });
    assert.equal(early.status, 409);
    const rider = await driveTo(id, "ACCEPTED");

    assert.equal((await customer(`/api/orders/${id}/messages`, { json: { body: "Gate 2 please" } })).status, 200);
    assert.equal((await rider(`/api/orders/${id}/messages`, { json: { body: "On my way" } })).status, 200);

    const thread = await rider(`/api/orders/${id}/messages`);
    assert.equal(thread.body.canSend, true);
    const texts = thread.body.items.filter((m: { kind: string }) => m.kind === "text").map((m: { body: string }) => m.body);
    assert.deepEqual(texts, ["Gate 2 please", "On my way"]);
    assert.ok(thread.body.items.some((m: { kind: string }) => m.kind === "system"), "status changes appear as system messages");

    const stranger = await newUser("customer");
    const otherRider = await onlineRider();
    assert.equal((await stranger(`/api/orders/${id}/messages`)).status, 404);
    assert.equal((await otherRider(`/api/orders/${id}/messages`)).status, 404);
    assert.equal((await otherRider(`/api/orders/${id}/messages`, { json: { body: "hi" } })).status, 404);

    const admin = await login("admin@logipulse.pk");
    assert.equal((await admin(`/api/orders/${id}/messages`)).status, 200, "ops can read for support");
    assert.equal((await admin(`/api/orders/${id}/messages`, { json: { body: "ops here" } })).status, 403, "ops can't post into the private chat");
  });

  it("tracks unread messages and clears them when the thread is opened", async () => {
    const id = await createOrder(customer);
    const rider = await driveTo(id, "ACCEPTED");
    await rider(`/api/orders/${id}/messages`, { json: { body: "1" } });
    await rider(`/api/orders/${id}/messages`, { json: { body: "2" } });
    assert.equal((await customer("/api/unread")).body.counts[id], 2);
    assert.equal((await rider("/api/unread")).body.counts[id], undefined, "own messages are never unread");
    await customer(`/api/orders/${id}/messages`);
    assert.equal((await customer("/api/unread")).body.counts[id], undefined);
    const seen = (await rider(`/api/orders/${id}/messages`)).body.items.filter((m: { body: string }) => m.body === "2")[0];
    assert.ok(seen.readAt, "sender sees it was read");
  });

  it("closes after delivery and validates messages", async () => {
    const id = await createOrder(customer);
    const rider = await driveTo(id, "ACCEPTED");
    assert.equal((await customer(`/api/orders/${id}/messages`, { json: { body: "   " } })).status, 422);
    assert.equal((await customer(`/api/orders/${id}/messages`, { json: { body: "x".repeat(1001) } })).status, 422);
    assert.equal((await customer(`/api/orders/${id}/messages?after=1e400`)).status, 200, "junk cursor is ignored");
    for (const to of ["PICKED_UP", "IN_TRANSIT"]) assert.equal((await rider(`/api/orders/${id}/status`, { json: { to } })).status, 200);
    const [{ delivery_otp }] = await sql<{ delivery_otp: string }>("select delivery_otp from orders where id = $1", [id]);
    assert.equal((await rider(`/api/orders/${id}/status`, { json: { to: "DELIVERED", otp: delivery_otp } })).status, 200);
    assert.equal((await customer(`/api/orders/${id}/messages`)).body.canSend, false);
    assert.equal((await customer(`/api/orders/${id}/messages`, { json: { body: "thanks" } })).status, 409);
  });

  it("stores messages as plain text (no HTML is interpreted server-side)", async () => {
    const id = await createOrder(customer);
    const rider = await driveTo(id, "ACCEPTED");
    const evil = `<img src=x onerror=alert(1)>'; drop table orders; --`;
    await customer(`/api/orders/${id}/messages`, { json: { body: evil } });
    const got = (await rider(`/api/orders/${id}/messages`)).body.items.find((m: { body: string }) => m.body === evil);
    assert.ok(got, "round-trips byte for byte");
    assert.ok((await sql("select 1 from orders limit 1")).length === 1, "orders table intact");
  });
});

describe("public tracking link", () => {
  it("works only with the signed key from the customer's share link", async () => {
    const id = await createOrder(customer);
    const { code, trackingKey } = (await customer(`/api/orders/${id}`)).body.order;
    const ok = await request(`/api/track/${code}?k=${encodeURIComponent(trackingKey)}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.code, code);
    for (const bad of ["", "?k=", "?k=AAAAAAAAAAAAAAAA", `?k=${trackingKey}x`]) {
      assert.equal((await request(`/api/track/${code}${bad}`)).status, 404, bad || "no key");
    }
    // A valid key for one order doesn't open its neighbours (no enumeration).
    assert.equal((await request(`/api/track/LP-${1000 + id - 1}?k=${encodeURIComponent(trackingKey)}`)).status, 404);
  });

  it("shares only what the recipient needs", async () => {
    const id = await createOrder(customer, { recipientName: "Hira Baig", recipientPhone: "+92 300 4445566" });
    const rider = await driveTo(id, "IN_TRANSIT");
    await rider("/api/rider/location", { method: "PUT", json: { lat: 24.84, lng: 67.02 } });
    const { code, trackingKey } = (await customer(`/api/orders/${id}`)).body.order;
    const t = (await request(`/api/track/${code}?k=${trackingKey}`)).body;
    const text = JSON.stringify(t);
    assert.equal(t.recipientFirstName, "Hira");
    assert.ok(!text.includes("4445566"), "no recipient phone");
    assert.ok(!text.includes("5550101"), "no rider/customer phone");
    assert.ok(!("otp" in t) && !text.includes(customer.email), "no code, no customer identity");
    assert.equal(t.rider.name, "Test");
    assert.deepEqual([t.rider.location.lat, t.rider.location.lng], [24.84, 67.02]);
  });

  it("stops sharing the rider's position once the delivery is over", async () => {
    const id = await createOrder(customer);
    await driveTo(id, "DELIVERED");
    const { code, trackingKey } = (await customer(`/api/orders/${id}`)).body.order;
    const t = (await request(`/api/track/${code}?k=${trackingKey}`)).body;
    assert.equal(t.status, "DELIVERED");
    assert.equal(t.rider.location, null);
  });
});

// ---------------------------------------------------------------------------
// Server-Sent Events
// ---------------------------------------------------------------------------
type Sse = { events: { id: number; event: string; data: Record<string, unknown> }[]; close: () => void; waitFor: (fn: (e: Sse["events"][number]) => boolean, ms?: number) => Promise<Sse["events"][number]> };

async function stream(cookie: string, lastEventId?: number): Promise<Sse> {
  const ac = new AbortController();
  const res = await fetch(`${BASE}/api/stream`, { headers: { cookie, ...(lastEventId ? { "last-event-id": String(lastEventId) } : {}) }, signal: ac.signal });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /text\/event-stream/);
  const events: Sse["events"] = [];
  const decoder = new TextDecoder();
  let buf = "";
  void (async () => {
    try {
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        buf += decoder.decode(chunk, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const raw = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const f = Object.fromEntries(raw.split("\n").filter((l) => l && !l.startsWith(":")).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));
          if (f.event) events.push({ id: Number(f.id), event: f.event, data: JSON.parse(f.data || "{}") });
        }
      }
    } catch {}
  })();
  const waitFor: Sse["waitFor"] = async (fn, ms = 6000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const hit = events.find(fn);
      if (hit) return hit;
      await sleep(50);
    }
    throw new Error(`event not received in ${ms}ms; got ${JSON.stringify(events.map((e) => [e.event, e.data.type, e.data.orderId]))}`);
  };
  return { events, close: () => ac.abort(), waitFor };
}

describe("live stream", () => {
  it("rejects anonymous connections", async () => {
    assert.equal((await fetch(`${BASE}/api/stream`)).status, 401);
  });

  it("delivers a customer's own order changes within seconds, and nobody else's", async () => {
    const other = await newUser("customer");
    const mine = await stream(customer.cookie);
    const theirs = await stream(other.cookie);
    try {
      await mine.waitFor((e) => e.event === "ready");
      await theirs.waitFor((e) => e.event === "ready");
      const id = await createOrder(customer);
      const t0 = Date.now();
      await driveTo(id, "ACCEPTED");
      const got = await mine.waitFor((e) => e.data.type === "order.accepted" && e.data.orderId === id);
      assert.ok(Date.now() - t0 < 5000);
      assert.equal(got.event, "change");
      await sleep(1500);
      assert.ok(!theirs.events.some((e) => e.data.orderId === id), "other customers see nothing");
      const ids = mine.events.filter((e) => e.event === "change").map((e) => e.id);
      assert.equal(new Set(ids).size, ids.length, "no duplicate events");
      assert.ok(ids.every((v, i) => i === 0 || ids[i - 1] < v), "events arrive in order");
    } finally {
      mine.close();
      theirs.close();
    }
  });

  it("riders hear about new requests in the pool", async () => {
    const rider = await newUser("rider");
    const s = await stream(rider.cookie);
    try {
      await s.waitFor((e) => e.event === "ready");
      const id = await createOrder(customer, { priority: "URGENT" });
      const e = await s.waitFor((x) => x.data.type === "order.created" && x.data.orderId === id);
      assert.equal((e.data.data as { priority: string }).priority, "URGENT");
    } finally {
      s.close();
    }
  });

  it("resumes from Last-Event-ID without losing or repeating events", async () => {
    const first = await stream(customer.cookie);
    const ready = await first.waitFor((e) => e.event === "ready");
    first.close();
    // Things happen while the client is disconnected...
    const id = await createOrder(customer);
    await driveTo(id, "PICKED_UP");
    const resumed = await stream(customer.cookie, ready.id);
    try {
      await resumed.waitFor((e) => e.data.orderId === id && (e.data.data as { status?: string }).status === "PICKED_UP");
      const missed = resumed.events.filter((e) => e.data.orderId === id && e.data.type !== "message.created").map((e) => e.data.type);
      assert.deepEqual(missed, ["order.created", "order.accepted", "order.status"]);
      const ids = resumed.events.map((e) => e.id);
      assert.equal(new Set(ids).size, ids.length, "replay + live never duplicate");
      assert.ok(ids.every((v) => v > ready.id), "nothing older than the resume point");
    } finally {
      resumed.close();
    }
  });

  it("keeps working when event ids start over (database re-seeded while dashboards are open)", async () => {
    const s = await stream(customer.cookie);
    try {
      const ready = await s.waitFor((e) => e.event === "ready");
      // What a re-seed does to this table: newest events gone, id sequence wound back.
      const back = Math.max(1, ready.id - 40);
      await sql("delete from order_events where id > $1", [back]);
      await sql("select setval('order_events_id_seq', $1)", [back]);
      await s.waitFor((e) => e.event === "sync", 15_000);
      const id = await createOrder(customer);
      await s.waitFor((e) => e.data.type === "order.created" && e.data.orderId === id);
    } finally {
      s.close();
    }
    // A browser reconnecting with a Last-Event-ID from before the reset starts fresh instead of hearing nothing.
    const resumed = await stream(customer.cookie, 10_000_000);
    try {
      await resumed.waitFor((e) => e.event === "ready");
      const id = await createOrder(customer);
      await resumed.waitFor((e) => e.data.type === "order.created" && e.data.orderId === id);
    } finally {
      resumed.close();
    }
  });

  it("one shared poller serves every connection (health shows the live count)", async () => {
    const conns = await Promise.all(Array.from({ length: 25 }, () => stream(customer.cookie)));
    try {
      await Promise.all(conns.map((c) => c.waitFor((e) => e.event === "ready")));
      const h = await request("/api/health");
      assert.ok(h.body.liveConnections >= 25, String(h.body.liveConnections));
    } finally {
      conns.forEach((c) => c.close());
    }
    await sleep(500);
    const after = await request("/api/health");
    assert.ok(after.body.liveConnections < 25, `connections released (${after.body.liveConnections})`);
  });
});

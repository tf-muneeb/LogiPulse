/** Calls the service directly, so it needs DATABASE_URL (a disposable, seeded database) but no server. */
import "../support/server-only.mjs";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { pool, sql } from "./helpers";

const AGE = "75 days";
let demo: typeof import("@/server/demo");
let orders: typeof import("@/server/orders");
let stats: typeof import("@/server/stats");
let app: typeof import("@/db");

type Row = { id: number; status: string; priority: string; age_min: number };
const open = () =>
  sql<Row>(`select id, status, priority, extract(epoch from now() - created_at)::float / 60 as age_min
    from orders where status in ('PENDING','ACCEPTED','PICKED_UP','IN_TRANSIT') order by id`);

before(async () => {
  demo = await import("@/server/demo");
  orders = await import("@/server/orders");
  stats = await import("@/server/stats");
  app = await import("@/db");
  // Let the open queue sit untouched for 75 days, and let it escalate as it does live.
  const ids = (await open()).map((r) => r.id);
  await sql(`update orders set created_at = created_at - interval '${AGE}', accepted_at = accepted_at - interval '${AGE}',
    picked_up_at = picked_up_at - interval '${AGE}', in_transit_at = in_transit_at - interval '${AGE}' where id = any($1)`, [ids]);
  await sql(`update order_events set created_at = created_at - interval '${AGE}' where order_id = any($1)`, [ids]);
  await sql(`update messages set created_at = created_at - interval '${AGE}', read_at = read_at - interval '${AGE}' where order_id = any($1)`, [ids]);
});
after(async () => {
  delete process.env.DEMO_MODE;
  await Promise.all([pool.end(), app.pool.end()]);
});

describe("demo refresh", () => {
  it("does nothing unless DEMO_MODE is on", async () => {
    delete process.env.DEMO_MODE;
    await orders.runEscalation(true);
    const rows = await open();
    assert.ok(rows.length > 0);
    assert.ok(rows.every((r) => r.age_min > 74 * 1440), "real orders must keep their times");
  });

  it("makes stale open orders recent, at their booked priority, and leaves history alone", async () => {
    const history = () => sql(`select id, created_at, delivered_at, version from orders where status in ('DELIVERED','CANCELLED') order by id`);
    const gaps = () => sql(`select id, accepted_at - created_at as a, in_transit_at - picked_up_at as t from orders where accepted_at is not null order by id`);
    const [historyBefore, gapsBefore] = [await history(), await gaps()];

    process.env.DEMO_MODE = "1";
    await orders.runEscalation(true);

    const rows = await open();
    const waiting = rows.filter((r) => r.status === "PENDING");
    assert.ok(waiting.length > 0);
    assert.ok(waiting.every((r) => r.age_min >= 0 && r.age_min < 12), JSON.stringify(waiting));
    assert.ok(rows.every((r) => r.age_min >= 0 && r.age_min < 60), JSON.stringify(rows));
    const wrong = await sql(`select o.id from orders o join order_events e on e.order_id = o.id and e.type = 'order.created'
      where o.status = 'PENDING' and o.priority::text <> e.data->>'priority'`);
    assert.deepEqual(wrong, []);
    const odd = await sql(`select e.id from order_events e join orders o on o.id = e.order_id
      where o.status in ('PENDING','ACCEPTED','PICKED_UP','IN_TRANSIT') and (e.created_at > now() or e.created_at < o.created_at - interval '1 second')`);
    assert.deepEqual(odd, [], "timelines stay inside the order's own times");
    assert.deepEqual(await history(), historyBefore);
    assert.deepEqual(await gaps(), gapsBefore);
  });

  it("rolls old history into the last week, so the 24-hour figures are never empty", async () => {
    await sql(`update orders set created_at = created_at - interval '${AGE}', accepted_at = accepted_at - interval '${AGE}',
      picked_up_at = picked_up_at - interval '${AGE}', in_transit_at = in_transit_at - interval '${AGE}',
      delivered_at = delivered_at - interval '${AGE}', cancelled_at = cancelled_at - interval '${AGE}'
      where status in ('DELIVERED','CANCELLED')`);
    const durations = () => sql(`select id, delivered_at - created_at as d from orders where status = 'DELIVERED' order by id`);
    const before = await durations();
    assert.equal((await stats.adminOverview()).today.delivered, 0);

    await orders.runEscalation(true);

    assert.ok((await stats.adminOverview()).today.delivered > 0);
    const outside = await sql(`select id from orders where status in ('DELIVERED','CANCELLED')
      and (coalesce(delivered_at, cancelled_at) > now() or coalesce(delivered_at, cancelled_at) <= now() - interval '7 days')`);
    assert.deepEqual(outside, []);
    assert.deepEqual(await durations(), before);
  });

  it("leaves recent orders alone", async () => {
    assert.equal(await demo.refreshStaleDemoOrders(), 0);
    assert.equal(await demo.rollDemoHistory(), 0);
  });
});

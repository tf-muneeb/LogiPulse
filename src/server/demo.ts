import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** An open demo order untouched for this long is moved back to "just now". */
export const DEMO_STALE_MIN = 60;

/** Opt-in: only set DEMO_MODE=1 where every order in the database is demo data. */
export const demoMode = () => process.env.DEMO_MODE === "1";

/**
 * Seeded orders get real timestamps, so a public demo ages: with nobody working the queue, a
 * request seeded as "waiting 3 minutes" reads "waiting 1,790 hours" ten weeks later.
 *
 * Moves each stale open order forward as a whole, so its last step happened 1-11 minutes ago
 * and the gaps between its steps, timeline and chat are kept. Waiting requests also go back to
 * the priority they were booked with, because they all auto-escalate to URGENT while idle.
 * Finished orders are handled by rollDemoHistory.
 *
 * One statement, so it is atomic. SKIP LOCKED leaves an order alone while someone acts on it,
 * and keeps two server instances from moving the same order twice.
 */
export async function refreshStaleDemoOrders() {
  const res = await db.execute(sql`
    with stale as (
      select o.id, o.status = 'PENDING' as pending,
        now() - make_interval(mins => 1 + o.id % 11) - greatest(o.created_at, o.accepted_at, o.picked_up_at, o.in_transit_at) as delta,
        (select e.data->>'priority' from order_events e where e.order_id = o.id and e.type = 'order.created' order by e.id limit 1) as booked
      from orders o
      where o.status in ('PENDING', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT')
        and greatest(o.created_at, o.accepted_at, o.picked_up_at, o.in_transit_at) < now() - make_interval(mins => ${DEMO_STALE_MIN})
      for update of o skip locked
    ), escalations as (
      delete from order_events e using stale s
      where e.order_id = s.id and s.pending and e.type = 'order.escalated'
    ), events as (
      update order_events e set created_at = least(e.created_at + s.delta, now())
      from stale s where e.order_id = s.id and not (s.pending and e.type = 'order.escalated')
    ), chat as (
      update messages m set created_at = least(m.created_at + s.delta, now()), read_at = least(m.read_at + s.delta, now())
      from stale s where m.order_id = s.id
    )
    update orders o set
      created_at = o.created_at + s.delta,
      accepted_at = o.accepted_at + s.delta,
      picked_up_at = o.picked_up_at + s.delta,
      in_transit_at = o.in_transit_at + s.delta,
      escalated_at = case when s.pending then null else o.escalated_at + s.delta end,
      priority = case when s.pending then coalesce(s.booked::priority, o.priority) else o.priority end,
      updated_at = now(),
      version = o.version + 1
    from stale s where o.id = s.id`);
  return res.rowCount ?? 0;
}

/**
 * Keeps finished demo orders inside the last seven days, so "delivered in the last 24 hours",
 * earnings and the charts never run dry. Each one moves forward by whole weeks, which keeps its
 * weekday, time of day and duration, can never land in the future, and spreads visitors'
 * deliveries in among the seeded ones.
 */
export async function rollDemoHistory() {
  const res = await db.execute(sql`
    with old as (
      select o.id, floor(extract(epoch from now() - coalesce(o.delivered_at, o.cancelled_at)) / 604800)::int * interval '7 days' as delta
      from orders o
      where o.status in ('DELIVERED', 'CANCELLED') and coalesce(o.delivered_at, o.cancelled_at) <= now() - interval '7 days'
      for update of o skip locked
    ), events as (
      update order_events e set created_at = least(e.created_at + h.delta, now()) from old h where e.order_id = h.id
    ), chat as (
      update messages m set created_at = least(m.created_at + h.delta, now()), read_at = least(m.read_at + h.delta, now())
      from old h where m.order_id = h.id
    ), reviews as (
      update ratings r set created_at = least(r.created_at + h.delta, now()), updated_at = least(r.updated_at + h.delta, now())
      from old h where r.order_id = h.id
    )
    update orders o set
      created_at = o.created_at + h.delta,
      accepted_at = o.accepted_at + h.delta,
      picked_up_at = o.picked_up_at + h.delta,
      in_transit_at = o.in_transit_at + h.delta,
      delivered_at = o.delivered_at + h.delta,
      cancelled_at = o.cancelled_at + h.delta,
      escalated_at = o.escalated_at + h.delta,
      updated_at = least(o.updated_at + h.delta, now())
    from old h where o.id = h.id`);
  return res.rowCount ?? 0;
}

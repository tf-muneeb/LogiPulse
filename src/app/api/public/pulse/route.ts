import { sql } from "drizzle-orm";
import { db } from "@/db";
import { demoMode } from "@/server/demo";
import { handler } from "@/server/http";
import { runEscalation } from "@/server/orders";

/** Public heartbeat for the sign-in screen. Positions are coarsened to ~100 m. */
export const GET = handler({ public: true, limit: 60 }, async () => {
  // On a demo the landing page is usually the first thing opened, before any dashboard.
  if (demoMode()) await runEscalation().catch((e) => console.error("[demo]", e));
  const [stats, riders, pickups] = await Promise.all([
    db.execute<{ online: number; open: number; delivered: number; avg: number }>(sql`
      select
        (select count(*)::int from riders where is_online) as online,
        (select count(*)::int from orders where status in ('PENDING','ACCEPTED','PICKED_UP','IN_TRANSIT')) as open,
        (select count(*)::int from orders where delivered_at >= now() - interval '24 hours') as delivered,
        (select coalesce(avg(extract(epoch from (delivered_at - created_at)) / 60), 0)::float from orders where delivered_at >= now() - interval '7 days') as avg
    `),
    db.execute<{ lat: number; lng: number }>(sql`select round(lat::numeric, 3)::float as lat, round(lng::numeric, 3)::float as lng from riders where is_online and lat is not null limit 200`),
    db.execute<{ lat: number; lng: number; priority: string }>(sql`select round(pickup_lat::numeric, 3)::float as lat, round(pickup_lng::numeric, 3)::float as lng, priority from orders where status = 'PENDING' limit 200`),
  ]);
  const r = stats.rows[0];
  return {
    onlineRiders: r.online,
    openOrders: r.open,
    deliveredToday: r.delivered,
    avgDeliveryMin: Math.round(r.avg),
    riders: riders.rows,
    pickups: pickups.rows,
  };
});

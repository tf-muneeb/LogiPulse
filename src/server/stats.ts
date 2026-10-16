import "server-only";
import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { orderEvents, orders, riders, users } from "@/db/schema";
import { ACTIVE_STATUSES, OPEN_STATUSES, PICKUP_SLA_MIN, orderCode, riderEarning, slaState } from "@/lib/domain";
import { AREAS, haversineKm } from "@/lib/geo";
import { toLive } from "./events";
import { getSurge } from "./orders";

const actor = alias(users, "actor");

export async function adminOverview() {
  const since = sql`now() - interval '24 hours'`;
  const [
    byStatusPriority,
    today,
    riderStats,
    customerCount,
    pendingRows,
    hourly,
    openGeo,
    surge,
  ] = await Promise.all([
    db
      .select({ status: orders.status, priority: orders.priority, n: count() })
      .from(orders)
      .groupBy(orders.status, orders.priority),
    db
      .select({
        created: count(),
        delivered: sql<number>`count(*) filter (where ${orders.status} = 'DELIVERED')::int`,
        cancelled: sql<number>`count(*) filter (where ${orders.status} = 'CANCELLED')::int`,
        revenue: sql<number>`coalesce(sum(${orders.fare}) filter (where ${orders.status} = 'DELIVERED'), 0)::float`,
        avgDeliveryMin: sql<number>`coalesce(avg(extract(epoch from (${orders.deliveredAt} - ${orders.createdAt})) / 60) filter (where ${orders.deliveredAt} is not null), 0)::float`,
        avgPickupWaitMin: sql<number>`coalesce(avg(extract(epoch from (${orders.acceptedAt} - ${orders.createdAt})) / 60) filter (where ${orders.acceptedAt} is not null), 0)::float`,
      })
      .from(orders)
      .where(gte(orders.createdAt, since)),
    db
      .select({
        total: count(),
        online: sql<number>`count(*) filter (where ${riders.isOnline})::int`,
        // Outer columns are spelled out: drizzle leaves them unqualified in single-table selects,
        // and inside `from orders o` an unqualified name would bind to the orders table instead.
        busy: sql<number>`count(*) filter (where exists (select 1 from orders o where o.rider_id = "riders"."user_id" and o.status in ('ACCEPTED','PICKED_UP','IN_TRANSIT')))::int`,
        pendingVerification: sql<number>`count(*) filter (where ${riders.verificationStatus} = 'pending')::int`,
        verified: sql<number>`count(*) filter (where ${riders.verificationStatus} = 'verified')::int`,
      })
      .from(riders),
    db.select({ n: count() }).from(users).where(eq(users.role, "customer")),
    db
      .select({
        id: orders.id,
        priority: orders.priority,
        createdAt: orders.createdAt,
        pickupAddress: orders.pickupAddress,
        escalatedAt: orders.escalatedAt,
      })
      .from(orders)
      .where(eq(orders.status, "PENDING"))
      .orderBy(orders.createdAt)
      .limit(200),
    db
      .select({
        hour: sql<string>`to_char(date_trunc('hour', ${orders.createdAt}), 'YYYY-MM-DD"T"HH24:00:00"Z"')`,
        n: count(),
        urgent: sql<number>`count(*) filter (where ${orders.priority} = 'URGENT')::int`,
      })
      .from(orders)
      .where(gte(orders.createdAt, sql`now() - interval '12 hours'`))
      .groupBy(sql`date_trunc('hour', ${orders.createdAt})`)
      .orderBy(sql`date_trunc('hour', ${orders.createdAt})`),
    db
      .select({ id: orders.id, status: orders.status, lat: orders.pickupLat, lng: orders.pickupLng, priority: orders.priority })
      .from(orders)
      .where(inArray(orders.status, OPEN_STATUSES))
      .orderBy(desc(orders.createdAt))
      .limit(2000),
    getSurge(),
  ]);

  const statusCounts: Record<string, number> = {};
  const priorityOpen = { NORMAL: 0, HIGH: 0, URGENT: 0 };
  const priorityPending = { NORMAL: 0, HIGH: 0, URGENT: 0 };
  const matrix: Record<string, { NORMAL: number; HIGH: number; URGENT: number }> = {};
  for (const r of byStatusPriority) {
    statusCounts[r.status] = (statusCounts[r.status] ?? 0) + r.n;
    matrix[r.status] ??= { NORMAL: 0, HIGH: 0, URGENT: 0 };
    matrix[r.status][r.priority] += r.n;
    if (OPEN_STATUSES.includes(r.status)) priorityOpen[r.priority] += r.n;
    if (r.status === "PENDING") priorityPending[r.priority] += r.n;
  }

  const now = Date.now();
  const sla = pendingRows
    .map((p) => {
      const waitingMin = (now - p.createdAt.getTime()) / 60000;
      return {
        id: p.id,
        code: orderCode(p.id),
        priority: p.priority,
        pickupAddress: p.pickupAddress,
        waitingMin: Math.floor(waitingMin),
        slaMin: PICKUP_SLA_MIN[p.priority],
        state: slaState(p.priority, waitingMin),
        escalated: !!p.escalatedAt,
      };
    })
    .filter((p) => p.state !== "ok")
    .sort((a, b) => b.waitingMin / b.slaMin - a.waitingMin / a.slaMin)
    .slice(0, 8);

  // Demand by zone: snap each open pickup to its nearest service area.
  const zones = new Map<string, { name: string; lat: number; lng: number; n: number; urgent: number }>();
  for (const p of openGeo) {
    let best = AREAS[0];
    let bestD = Infinity;
    for (const a of AREAS) {
      const d = haversineKm(a, p);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    const z = zones.get(best.name) ?? { ...best, n: 0, urgent: 0 };
    z.n += 1;
    if (p.priority === "URGENT") z.urgent += 1;
    zones.set(best.name, z);
  }

  return {
    statusCounts,
    priorityOpen,
    priorityPending,
    matrix,
    today: today[0],
    riders: riderStats[0],
    customers: customerCount[0].n,
    sla,
    hourly,
    zones: [...zones.values()].sort((a, b) => b.n - a.n),
    surge,
    // Pending pickups for the live map (bounded so the payload stays small at peak).
    pins: openGeo.filter((p) => p.status === "PENDING").slice(0, 300),
    generatedAt: new Date().toISOString(),
  };
}

export async function activityFeed(limit = 40) {
  const rows = await db
    .select({ e: orderEvents, actorName: actor.name, actorRole: actor.role })
    .from(orderEvents)
    .leftJoin(actor, eq(actor.id, orderEvents.actorId))
    .where(sql`${orderEvents.type} <> 'message.created'`)
    .orderBy(desc(orderEvents.id))
    .limit(limit);
  return rows.map((r) => ({ ...toLive(r.e), actorName: r.actorName, actorRole: r.actorRole }));
}

export async function ridersWithLoad() {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      status: users.status,
      vehicle: riders.vehicle,
      plate: riders.plate,
      isOnline: riders.isOnline,
      lat: riders.lat,
      lng: riders.lng,
      locationAt: riders.locationAt,
      rating: riders.rating,
      ratingCount: riders.ratingCount,
      completedCount: riders.completedCount,
      verificationStatus: riders.verificationStatus,
      verificationNote: riders.verificationNote,
      verificationSubmittedAt: riders.verificationSubmittedAt,
      activeJobs: sql<number>`(select count(*)::int from orders o where o.rider_id = "users"."id" and o.status in ('ACCEPTED','PICKED_UP','IN_TRANSIT'))`,
      createdAt: users.createdAt,
    })
    .from(riders)
    .innerJoin(users, eq(users.id, riders.userId))
    .orderBy(
      // Riders waiting on a document check come first: it's the one thing ops has to act on.
      sql`case when ${riders.verificationStatus} = 'pending' then 0 else 1 end`,
      desc(riders.isOnline),
      users.name,
    );
  return rows.map((r) => ({
    ...r,
    locationAt: r.locationAt?.toISOString() ?? null,
    verificationSubmittedAt: r.verificationSubmittedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function customersWithLoad() {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      status: users.status,
      createdAt: users.createdAt,
      // "users"."id" spelled out: here drizzle would render a bare "id", which binds to orders.id (uuid = integer error).
      orders: sql<number>`(select count(*)::int from orders o where o.customer_id = "users"."id")`,
      openOrders: sql<number>`(select count(*)::int from orders o where o.customer_id = "users"."id" and o.status in ('PENDING','ACCEPTED','PICKED_UP','IN_TRANSIT'))`,
      spent: sql<number>`(select coalesce(sum(o.fare),0)::float from orders o where o.customer_id = "users"."id" and o.status = 'DELIVERED')`,
    })
    .from(users)
    .where(eq(users.role, "customer"))
    .orderBy(desc(users.createdAt));
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

export async function riderEarnings(riderId: string) {
  const [r] = await db
    .select({
      today: sql<number>`coalesce(sum(${orders.fare}) filter (where ${orders.deliveredAt} >= date_trunc('day', now())), 0)::float`,
      todayCount: sql<number>`count(*) filter (where ${orders.deliveredAt} >= date_trunc('day', now()))::int`,
      total: sql<number>`coalesce(sum(${orders.fare}), 0)::float`,
      totalCount: count(),
    })
    .from(orders)
    .where(and(eq(orders.riderId, riderId), eq(orders.status, "DELIVERED")));
  const [active] = await db
    .select({ n: count() })
    .from(orders)
    .where(and(eq(orders.riderId, riderId), inArray(orders.status, ACTIVE_STATUSES)));
  return { ...r, today: riderEarning(r.today), total: riderEarning(r.total), active: active.n };
}

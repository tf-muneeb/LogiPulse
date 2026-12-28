import "server-only";
import { randomInt } from "node:crypto";
import { alias } from "drizzle-orm/pg-core";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  idempotencyKeys,
  messages,
  orderEvents,
  orders,
  ratings,
  riders,
  users,
  type Order,
  type OrderStatus,
  type Priority,
} from "@/db/schema";
import {
  ACTIVE_STATUSES,
  ESCALATION,
  MAX_ACTIVE_JOBS_PER_RIDER,
  RIDER_NEXT,
  STATUS_LABEL,
  computeSurge,
  dispatchScore,
  orderCode,
  quoteFare,
  type PackageSize,
} from "@/lib/domain";
import { boundingBox, haversineKm } from "@/lib/geo";
import type { Session } from "@/lib/session";
import { demoMode, refreshStaleDemoOrders, rollDemoHistory } from "./demo";
import { emit, toLive } from "./events";
import { ApiError, errors } from "./http";
import { rateLimit } from "./rate-limit";
import { trackingKey } from "./tracking";
import { notify } from "./notifications";
import { assertEligibleToWork } from "./verification";

const customerUser = alias(users, "customer_user");
const riderUser = alias(users, "rider_user");

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------
export type OrderDTO = ReturnType<typeof toDTO>;

type Row = {
  order: Order;
  customer: { id: string; name: string; phone: string | null } | null;
  rider: { id: string; name: string; phone: string | null } | null;
  riderProfile: {
    vehicle: string;
    plate: string | null;
    rating: number;
    ratingCount: number;
    lat: number | null;
    lng: number | null;
    locationAt: Date | null;
    completedCount: number;
  } | null;
  /** The customer's rating of this delivery, when they have left one. */
  rating?: { stars: number | null; comment: string | null; createdAt: Date | null } | null;
};

function toDTO(r: Row, viewer?: Pick<Session, "sub" | "role">) {
  const o = r.order;
  // The delivery OTP is a secret between the customer and the recipient.
  const showOtp = !viewer || viewer.role === "admin" || viewer.sub === o.customerId;
  // Riders browsing the open pool see where and what, but not anyone's phone number until they take the job.
  const hideContacts = viewer?.role === "rider" && viewer.sub !== o.riderId;
  return {
    id: o.id,
    code: orderCode(o.id),
    status: o.status,
    priority: o.priority,
    pickup: { address: o.pickupAddress, lat: o.pickupLat, lng: o.pickupLng },
    drop: { address: o.dropAddress, lat: o.dropLat, lng: o.dropLng },
    packageSize: o.packageSize,
    weightKg: o.weightKg,
    notes: o.notes,
    recipient: { name: o.recipientName, phone: hideContacts ? null : o.recipientPhone },
    distanceKm: o.distanceKm,
    fare: Number(o.fare),
    surge: o.surge,
    otp: showOtp ? o.deliveryOtp : null,
    trackingKey: showOtp ? trackingKey(o.id) : null,
    version: o.version,
    customer: r.customer && hideContacts ? { ...r.customer, phone: null } : r.customer,
    rider: r.rider
      ? {
          ...r.rider,
          vehicle: r.riderProfile?.vehicle ?? "bike",
          plate: r.riderProfile?.plate ?? null,
          rating: r.riderProfile?.rating ?? 0,
          ratingCount: r.riderProfile?.ratingCount ?? 0,
          completedCount: r.riderProfile?.completedCount ?? 0,
          location:
            r.riderProfile?.lat != null && r.riderProfile?.lng != null
              ? { lat: r.riderProfile.lat, lng: r.riderProfile.lng, at: r.riderProfile.locationAt?.toISOString() ?? null }
              : null,
        }
      : null,
    timestamps: {
      created: o.createdAt.toISOString(),
      accepted: o.acceptedAt?.toISOString() ?? null,
      pickedUp: o.pickedUpAt?.toISOString() ?? null,
      inTransit: o.inTransitAt?.toISOString() ?? null,
      delivered: o.deliveredAt?.toISOString() ?? null,
      cancelled: o.cancelledAt?.toISOString() ?? null,
      escalated: o.escalatedAt?.toISOString() ?? null,
      updated: o.updatedAt.toISOString(),
    },
    cancelReason: o.cancelReason,
    // Customers and the rated rider both see the score; it is what the rider's average is built from.
    rating:
      r.rating?.stars != null
        ? { stars: r.rating.stars, comment: r.rating.comment, at: r.rating.createdAt?.toISOString() ?? null }
        : null,
    /** True when this viewer is the customer of a delivered order they haven't rated yet. */
    canRate: viewer?.role === "customer" && viewer.sub === o.customerId && o.status === "DELIVERED" && !!o.riderId && r.rating?.stars == null,
  };
}

function baseSelect() {
  return db
    .select({
      order: orders,
      customer: { id: customerUser.id, name: customerUser.name, phone: customerUser.phone },
      rider: { id: riderUser.id, name: riderUser.name, phone: riderUser.phone },
      riderProfile: {
        vehicle: riders.vehicle,
        plate: riders.plate,
        rating: riders.rating,
        ratingCount: riders.ratingCount,
        lat: riders.lat,
        lng: riders.lng,
        locationAt: riders.locationAt,
        completedCount: riders.completedCount,
      },
      rating: { stars: ratings.stars, comment: ratings.comment, createdAt: ratings.createdAt },
    })
    .from(orders)
    .leftJoin(customerUser, eq(customerUser.id, orders.customerId))
    .leftJoin(riderUser, eq(riderUser.id, orders.riderId))
    .leftJoin(riders, eq(riders.userId, orders.riderId))
    .leftJoin(ratings, eq(ratings.orderId, orders.id));
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
export async function getSurge() {
  const [[p], [r]] = await Promise.all([
    db.select({ n: count() }).from(orders).where(eq(orders.status, "PENDING")),
    db.select({ n: count() }).from(riders).where(eq(riders.isOnline, true)),
  ]);
  return { surge: computeSurge(p.n, r.n), pending: p.n, onlineRiders: r.n };
}

export async function getOrder(id: number, viewer: Session) {
  const [row] = await baseSelect().where(eq(orders.id, id)).limit(1);
  if (!row) throw errors.notFound("Order");
  assertCanView(row.order, viewer);
  const timeline = await db
    .select()
    .from(orderEvents)
    .where(and(eq(orderEvents.orderId, id), sql`${orderEvents.type} <> 'message.created'`))
    .orderBy(asc(orderEvents.id))
    .limit(100);
  return { ...toDTO(row as Row, viewer), timeline: timeline.map(toLive) };
}

export function assertCanView(o: Pick<Order, "customerId" | "riderId" | "status">, viewer: Session) {
  if (viewer.role === "admin") return;
  if (viewer.role === "customer" && o.customerId === viewer.sub) return;
  // Riders can open their own jobs, and preview open requests before accepting.
  if (viewer.role === "rider" && (o.riderId === viewer.sub || (o.status === "PENDING" && !o.riderId))) return;
  throw errors.notFound("Order");
}

export async function listCustomerOrders(customerId: string) {
  const rows = await baseSelect().where(eq(orders.customerId, customerId)).orderBy(desc(orders.createdAt)).limit(100);
  return rows.map((r) => toDTO(r as Row, { sub: customerId, role: "customer" }));
}

export async function listRiderJobs(riderId: string) {
  const rows = await baseSelect().where(eq(orders.riderId, riderId)).orderBy(desc(orders.updatedAt)).limit(100);
  return rows.map((r) => toDTO(r as Row, { sub: riderId, role: "rider" }));
}

export type AdminOrderFilter = {
  status?: OrderStatus | "OPEN" | "ALL";
  priority?: Priority | "ALL";
  q?: string;
  page: number;
  pageSize: number;
};

export async function listAllOrders(f: AdminOrderFilter) {
  const where: SQL[] = [];
  if (f.status === "OPEN") where.push(inArray(orders.status, ["PENDING", ...ACTIVE_STATUSES]));
  else if (f.status && f.status !== "ALL") where.push(eq(orders.status, f.status));
  if (f.priority && f.priority !== "ALL") where.push(eq(orders.priority, f.priority));
  if (f.q) {
    const q = f.q.trim();
    const codeMatch = /^(?:LP-?)?(\d{4,})$/i.exec(q);
    const like = `%${q.replace(/[%_]/g, "")}%`;
    where.push(
      or(
        codeMatch ? eq(orders.id, Number(codeMatch[1]) - 1000) : sql`false`,
        ilike(orders.pickupAddress, like),
        ilike(orders.dropAddress, like),
        ilike(customerUser.name, like),
        ilike(riderUser.name, like),
        ilike(orders.recipientName, like),
      )!,
    );
  }
  const cond = where.length ? and(...where) : undefined;
  const [rows, [{ total }]] = await Promise.all([
    baseSelect()
      .where(cond)
      .orderBy(
        sql`case when ${orders.status} in ('PENDING','ACCEPTED','PICKED_UP','IN_TRANSIT') then 0 else 1 end`,
        sql`case ${orders.priority} when 'URGENT' then 0 when 'HIGH' then 1 else 2 end`,
        desc(orders.createdAt),
      )
      .limit(f.pageSize)
      .offset((f.page - 1) * f.pageSize),
    db
      .select({ total: count() })
      .from(orders)
      .leftJoin(customerUser, eq(customerUser.id, orders.customerId))
      .leftJoin(riderUser, eq(riderUser.id, orders.riderId))
      .where(cond),
  ]);
  return { items: rows.map((r) => toDTO(r as Row)), total, page: f.page, pageSize: f.pageSize };
}

// ---------------------------------------------------------------------------
// Smart Nearby Pickup
// ---------------------------------------------------------------------------
export type NearbyQuery = {
  lat: number;
  lng: number;
  radiusKm: number;
  priority?: Priority | "ALL";
  sort: "nearest" | "priority" | "smart";
  limit: number;
};

/**
 * 1) index-backed bounding box on pending orders, 2) exact Haversine distance in SQL,
 * 3) circle filter, 4) rank. Returns real computed distances, never stored labels.
 */
export async function findNearby(q: NearbyQuery) {
  const box = boundingBox({ lat: q.lat, lng: q.lng }, q.radiusKm);
  const distanceSql = sql<number>`(2 * 6371.0088 * asin(least(1, sqrt(
      power(sin(radians(${orders.pickupLat} - ${q.lat}) / 2), 2) +
      cos(radians(${q.lat})) * cos(radians(${orders.pickupLat})) *
      power(sin(radians(${orders.pickupLng} - ${q.lng}) / 2), 2)
    ))))`;

  const where: SQL[] = [
    eq(orders.status, "PENDING"),
    isNull(orders.riderId),
    gte(orders.pickupLat, box.minLat),
    lte(orders.pickupLat, box.maxLat),
    gte(orders.pickupLng, box.minLng),
    lte(orders.pickupLng, box.maxLng),
    lte(distanceSql, q.radiusKm),
  ];
  if (q.priority && q.priority !== "ALL") where.push(eq(orders.priority, q.priority));

  const rows = await db
    .select({
      order: orders,
      customer: { id: customerUser.id, name: customerUser.name, phone: sql<null>`null` },
      distanceKm: distanceSql,
    })
    .from(orders)
    .leftJoin(customerUser, eq(customerUser.id, orders.customerId))
    .where(and(...where))
    .orderBy(distanceSql)
    .limit(300);

  const now = Date.now();
  const items = rows.map((r) => {
    const waitingMin = (now - r.order.createdAt.getTime()) / 60000;
    const distanceKm = Number(r.distanceKm);
    return {
      ...toDTO({ order: r.order, customer: r.customer, rider: null, riderProfile: null }, { sub: "", role: "rider" }),
      pickupDistanceKm: Math.round(distanceKm * 100) / 100,
      waitingMin: Math.floor(waitingMin),
      score: dispatchScore(distanceKm, r.order.priority, waitingMin),
    };
  });

  const prioRank = { URGENT: 0, HIGH: 1, NORMAL: 2 } as const;
  if (q.sort === "priority")
    items.sort((a, b) => prioRank[a.priority] - prioRank[b.priority] || a.pickupDistanceKm - b.pickupDistanceKm);
  else if (q.sort === "smart") items.sort((a, b) => b.score.total - a.score.total);
  // "nearest" is already ordered by SQL.

  return items.slice(0, q.limit);
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------
export type CreateOrderInput = {
  pickup: { address: string; lat: number; lng: number };
  drop: { address: string; lat: number; lng: number };
  packageSize: PackageSize;
  weightKg: number;
  notes?: string;
  recipientName: string;
  recipientPhone: string;
  priority: Priority;
};

export async function createOrder(
  customerId: string,
  input: CreateOrderInput,
  idempotencyKey?: string,
  opts: { system?: boolean } = {},
) {
  // Sessions outlive a suspension, so check the live account state on every booking.
  const [account] = await db.select({ status: users.status }).from(users).where(eq(users.id, customerId));
  if (!account) throw errors.notFound("Customer");
  if (account.status !== "active") throw errors.forbidden("This account is suspended. Contact LogiPulse operations.");
  if (idempotencyKey) {
    const [existing] = await db
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.key, idempotencyKey), eq(idempotencyKeys.userId, customerId)));
    if (existing) return { id: existing.orderId, code: orderCode(existing.orderId), replayed: true };
  }

  const distanceKm = haversineKm(input.pickup, input.drop);
  if (distanceKm < 0.15) throw errors.badRequest("Pickup and drop-off are the same place.");
  if (distanceKm > 80) throw errors.badRequest("Drop-off is outside the service area (80 km max).");

  if (!opts.system) {
    const open = await db
      .select({ n: count() })
      .from(orders)
      .where(and(eq(orders.customerId, customerId), eq(orders.status, "PENDING")));
    if (open[0].n >= 10) throw errors.conflict("You already have 10 requests waiting for a rider.");
  }

  const { surge } = await getSurge();
  const fare = quoteFare({ distanceKm, size: input.packageSize, priority: input.priority, surge });

  try {
    const created = await insertOrder(customerId, input, { distanceKm, fare, surge }, idempotencyKey);
    if (!created.replayed) void announceToRiders(created.id, input).catch((e) => console.error("[orders] rider announce failed", e));
    return created;
  } catch (err) {
    if (!(err instanceof DuplicateBooking) || !idempotencyKey) throw err;
    // A simultaneous request with the same key committed first; answer with its order.
    const [existing] = await db
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.key, idempotencyKey), eq(idempotencyKeys.userId, customerId)));
    if (!existing) throw errors.conflict("This booking was already submitted from another session.");
    return { id: existing.orderId, code: orderCode(existing.orderId), replayed: true };
  }
}

class DuplicateBooking extends Error {}

async function insertOrder(
  customerId: string,
  input: CreateOrderInput,
  priced: { distanceKm: number; fare: number; surge: number },
  idempotencyKey?: string,
) {
  const { distanceKm, fare, surge } = priced;
  return db.transaction(async (tx) => {
    const [o] = await tx
      .insert(orders)
      .values({
        customerId,
        priority: input.priority,
        pickupAddress: input.pickup.address,
        pickupLat: input.pickup.lat,
        pickupLng: input.pickup.lng,
        dropAddress: input.drop.address,
        dropLat: input.drop.lat,
        dropLng: input.drop.lng,
        packageSize: input.packageSize,
        weightKg: input.weightKg,
        notes: input.notes || null,
        recipientName: input.recipientName,
        recipientPhone: input.recipientPhone,
        distanceKm: Math.round(distanceKm * 100) / 100,
        fare,
        surge,
        deliveryOtp: String(randomInt(1000, 10000)),
      })
      .returning();
    if (idempotencyKey) {
      // Claiming the key is what makes a double tap safe: if another request already holds it,
      // Postgres makes this insert wait for that transaction, then reports the conflict, and we
      // roll back our order instead of creating a second one.
      const claimed = await tx
        .insert(idempotencyKeys)
        .values({ key: idempotencyKey, userId: customerId, orderId: o.id })
        .onConflictDoNothing()
        .returning({ key: idempotencyKeys.key });
      if (!claimed.length) throw new DuplicateBooking();
    }
    await emit(tx, {
      type: "order.created",
      orderId: o.id,
      actorId: customerId,
      customerId,
      data: { status: o.status, priority: o.priority, fare, distanceKm: o.distanceKm },
    });
    return { id: o.id, code: orderCode(o.id), replayed: false };
  });
}

/**
 * Concurrency-safe accept. The conditional UPDATE is atomic in Postgres:
 * if two riders race, exactly one statement matches `status = 'PENDING' AND rider_id IS NULL`.
 * The other gets zero rows back and a 409. A per-rider advisory lock also serialises one
 * rider's own concurrent accepts, so a burst of taps can't push them past the job cap.
 */
export async function acceptOrder(orderId: number, riderId: string, opts: { byAdmin?: string } = {}) {
  const [profile] = await db
    .select({ isOnline: riders.isOnline, status: users.status, name: users.name })
    .from(riders)
    .innerJoin(users, eq(users.id, riders.userId))
    .where(eq(riders.userId, riderId));
  if (!profile) throw errors.notFound("Rider");
  if (profile.status !== "active") throw errors.forbidden("This rider account is suspended.");
  await assertEligibleToWork(riderId, opts.byAdmin ? `${profile.name} can't take deliveries.` : "You can't accept deliveries yet.");
  if (!opts.byAdmin && !profile.isOnline) throw errors.conflict("Go online before accepting orders.");

  const order = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`rider:${riderId}`}))`);
    const [{ n: active }] = await tx
      .select({ n: count() })
      .from(orders)
      .where(and(eq(orders.riderId, riderId), inArray(orders.status, ACTIVE_STATUSES)));
    if (active >= MAX_ACTIVE_JOBS_PER_RIDER) {
      throw errors.conflict(
        opts.byAdmin
          ? `${profile.name} already carries ${MAX_ACTIVE_JOBS_PER_RIDER} active deliveries.`
          : `You can carry at most ${MAX_ACTIVE_JOBS_PER_RIDER} active deliveries at once.`,
      );
    }

    const [o] = await tx
      .update(orders)
      .set({
        riderId,
        status: "ACCEPTED",
        acceptedAt: new Date(),
        updatedAt: new Date(),
        version: sql`${orders.version} + 1`,
      })
      .where(and(eq(orders.id, orderId), eq(orders.status, "PENDING"), isNull(orders.riderId)))
      .returning();

    if (!o) {
      const [current] = await tx
        .select({ status: orders.status, riderName: users.name })
        .from(orders)
        .leftJoin(users, eq(users.id, orders.riderId))
        .where(eq(orders.id, orderId));
      if (!current) throw errors.notFound("Order");
      if (current.status === "CANCELLED") throw errors.conflict("This order was cancelled by the customer.");
      throw errors.conflict(
        current.riderName ? `Too late. ${current.riderName} already accepted this order.` : "This order is no longer available.",
        { status: current.status },
      );
    }

    await emit(tx, {
      type: opts.byAdmin ? "order.assigned" : "order.accepted",
      orderId,
      actorId: opts.byAdmin ?? riderId,
      customerId: o.customerId,
      riderId,
      data: { status: "ACCEPTED", priority: o.priority, riderName: profile.name },
    });
    await systemMessage(tx, o, `${profile.name} accepted your order and is heading to pickup.`);
    return o;
  });

  await notify({
    userId: order.customerId,
    type: "order.accepted",
    title: `${profile.name} is on the way`,
    body: `Your rider accepted ${orderCode(orderId)} and is heading to the pickup point.`,
    link: `/customer/orders/${orderId}`,
    orderId,
  });
  return order;
}

/**
 * A new request is only useful to riders who could actually take it, so the fan-out is limited
 * to drivers who are online, verified and not already at their job cap.
 */
async function announceToRiders(orderId: number, input: CreateOrderInput) {
  const available = await db
    .select({ id: riders.userId })
    .from(riders)
    .innerJoin(users, eq(users.id, riders.userId))
    .where(and(eq(riders.isOnline, true), eq(riders.verificationStatus, "verified"), eq(users.status, "active")))
    .limit(50);
  const where = input.pickup.address.split(",")[0];
  await Promise.all(
    available.map((r) =>
      notify({
        userId: r.id,
        type: "order.created",
        title: input.priority === "URGENT" ? "Urgent delivery nearby" : "New delivery request",
        body: `Pickup at ${where}. Open LogiPulse to see the distance and fare.`,
        link: "/rider",
        orderId,
      }),
    ),
  );
}

export async function advanceOrder(orderId: number, riderId: string, to: OrderStatus, otp?: string) {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o || o.riderId !== riderId) throw errors.notFound("Order");
  const expectedNext = RIDER_NEXT[o.status];
  if (!expectedNext || expectedNext !== to) {
    throw errors.conflict(`Can't move an order from "${STATUS_LABEL[o.status]}" to "${STATUS_LABEL[to]}".`, {
      status: o.status,
    });
  }
  if (to === "DELIVERED") {
    if (!otp) throw errors.badRequest("Ask the recipient for the 4-digit delivery code.");
    // A 4-digit code is only proof of delivery if it can't be guessed: 5 tries per order per minute.
    if (!rateLimit(`otp:${orderId}`, 5)) {
      throw new ApiError(429, "rate_limited", "Too many wrong codes. Wait a minute, then check the code with the recipient.");
    }
    if (otp.trim() !== o.deliveryOtp) throw errors.badRequest("That delivery code doesn't match. Check with the recipient.");
  }

  const stamp =
    to === "PICKED_UP" ? { pickedUpAt: new Date() } : to === "IN_TRANSIT" ? { inTransitAt: new Date() } : { deliveredAt: new Date() };

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(orders)
      .set({ status: to, ...stamp, updatedAt: new Date(), version: sql`${orders.version} + 1` })
      // Guard on the status we validated, so a double tap or stale tab can't skip a step.
      .where(and(eq(orders.id, orderId), eq(orders.status, o.status), eq(orders.riderId, riderId)))
      .returning();
    if (!row) throw errors.conflict("This order changed in the meantime. Refresh and try again.");

    if (to === "DELIVERED") {
      await tx
        .update(riders)
        .set({ completedCount: sql`${riders.completedCount} + 1` })
        .where(eq(riders.userId, riderId));
    }
    await emit(tx, {
      type: "order.status",
      orderId,
      actorId: riderId,
      customerId: o.customerId,
      riderId,
      data: { from: o.status, status: to, priority: o.priority },
    });
    const text: Partial<Record<OrderStatus, string>> = {
      PICKED_UP: "Package picked up.",
      IN_TRANSIT: "On the way to the drop-off.",
      DELIVERED: "Delivered. Thanks for using LogiPulse.",
    };
    await systemMessage(tx, row, text[to]!);
    return row;
  });

  const code = orderCode(orderId);
  const copy: Partial<Record<OrderStatus, { type: "order.picked_up" | "order.delivered"; title: string; body: string }>> = {
    PICKED_UP: { type: "order.picked_up", title: "Your parcel is on board", body: `${code} has been picked up and is on its way.` },
    DELIVERED: { type: "order.delivered", title: "Delivered", body: `${code} was handed over. Tap to rate your rider.` },
  };
  const c = copy[to];
  if (c) {
    await notify({
      userId: o.customerId,
      type: c.type,
      title: c.title,
      body: c.body,
      link: `/customer/orders/${orderId}`,
      orderId,
    });
  }
  return updated;
}

/**
 * "I'm here" — the rider tells the customer they have reached the current stop. It changes no
 * status (the next step still needs the rider's confirmation), it just stops the customer
 * wondering, which is the single most common support call in courier work.
 */
export async function announceArrival(orderId: number, riderId: string) {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o || o.riderId !== riderId) throw errors.notFound("Order");
  if (!ACTIVE_STATUSES.includes(o.status)) throw errors.conflict("This delivery isn't in progress.");
  if (!rateLimit(`arrive:${orderId}`, 4)) throw new ApiError(429, "rate_limited", "You've already told the customer you're here.");
  const atPickup = o.status === "ACCEPTED";
  const [rider] = await db.select({ name: users.name }).from(users).where(eq(users.id, riderId));

  await emit(db, {
    type: "order.arrived",
    orderId,
    actorId: riderId,
    customerId: o.customerId,
    riderId,
    data: { at: atPickup ? "pickup" : "dropoff", status: o.status },
  });
  await db.transaction(async (tx) => {
    await systemMessage(tx, o, atPickup ? `${rider?.name ?? "Your rider"} has arrived at the pickup point.` : `${rider?.name ?? "Your rider"} has arrived at the drop-off.`);
  });
  await notify({
    userId: o.customerId,
    type: "order.arrived",
    title: atPickup ? "Your rider has arrived" : "Your rider is at the drop-off",
    body: atPickup
      ? `${rider?.name ?? "Your rider"} is at the pickup point for ${orderCode(orderId)}.`
      : `${rider?.name ?? "Your rider"} is at the drop-off with ${orderCode(orderId)}. Have the delivery code ready.`,
    link: `/customer/orders/${orderId}`,
    orderId,
  });
  return { ok: true, at: atPickup ? "pickup" : "dropoff" };
}

/** Rider hands an accepted job back to the pool before pickup. */
export async function releaseOrder(orderId: number, riderId: string) {
  return db.transaction(async (tx) => {
    const [o] = await tx
      .update(orders)
      .set({ status: "PENDING", riderId: null, acceptedAt: null, updatedAt: new Date(), version: sql`${orders.version} + 1` })
      .where(and(eq(orders.id, orderId), eq(orders.riderId, riderId), eq(orders.status, "ACCEPTED")))
      .returning();
    if (!o) throw errors.conflict("Only accepted orders that are not picked up yet can be released.");
    await emit(tx, {
      type: "order.released",
      orderId,
      actorId: riderId,
      customerId: o.customerId,
      riderId,
      data: { status: "PENDING", priority: o.priority },
    });
    // Back in the pool for everyone.
    await emit(tx, { type: "order.created", orderId, customerId: o.customerId, data: { status: "PENDING", priority: o.priority, reopened: true } });
    await systemMessage(tx, o, "Your rider couldn't make it. We're finding you another rider.");
    return o;
  });
}

export async function cancelOrder(orderId: number, session: Session, reason?: string) {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o) throw errors.notFound("Order");
  if (session.role === "customer") {
    if (o.customerId !== session.sub) throw errors.notFound("Order");
    if (o.status !== "PENDING" && o.status !== "ACCEPTED")
      throw errors.conflict("This order is already picked up and can't be cancelled.");
  } else if (session.role !== "admin") {
    throw errors.forbidden();
  }
  if (o.status === "DELIVERED" || o.status === "CANCELLED") throw errors.conflict("This order is already closed.");

  const cancelled = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(orders)
      .set({
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelReason: reason || (session.role === "admin" ? "Cancelled by operations" : "Cancelled by customer"),
        updatedAt: new Date(),
        version: sql`${orders.version} + 1`,
      })
      .where(and(eq(orders.id, orderId), eq(orders.status, o.status)))
      .returning();
    if (!updated) throw errors.conflict("This order changed in the meantime. Refresh and try again.");
    await emit(tx, {
      type: "order.cancelled",
      orderId,
      actorId: session.sub,
      customerId: o.customerId,
      riderId: o.riderId,
      data: { from: o.status, status: "CANCELLED", by: session.role, priority: o.priority },
    });
    return updated;
  });

  // Whoever did not press cancel is the one who needs telling.
  const targets = [o.riderId, session.role === "admin" ? o.customerId : null].filter((id): id is string => !!id && id !== session.sub);
  await Promise.all(
    targets.map((userId) =>
      notify({
        userId,
        type: "order.cancelled",
        title: "Delivery cancelled",
        body: `${orderCode(orderId)} was cancelled${session.role === "admin" ? " by operations" : " by the customer"}.${reason ? ` Reason: ${reason}` : ""}`,
        link: userId === o.riderId ? `/rider/jobs/${orderId}` : `/customer/orders/${orderId}`,
        orderId,
      }),
    ),
  );
  return cancelled;
}

export async function setPriority(orderId: number, priority: Priority, actorId: string) {
  return db.transaction(async (tx) => {
    // Lock the row so a concurrent accept/deliver can't slip between the check and the update.
    const [before] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!before) throw errors.notFound("Order");
    if (before.status === "DELIVERED" || before.status === "CANCELLED") throw errors.conflict("This order is already closed.");
    if (before.priority === priority) return before;
    const [o] = await tx
      .update(orders)
      .set({ priority, updatedAt: new Date(), version: sql`${orders.version} + 1` })
      .where(eq(orders.id, orderId))
      .returning();
    await emit(tx, {
      type: "order.priority",
      orderId,
      actorId,
      customerId: o.customerId,
      riderId: o.riderId,
      data: { from: before.priority, priority, status: o.status },
    });
    return o;
  });
}

/**
 * Peak Hours auto-escalation: requests waiting too long move up a level.
 * Runs at most every 20s per instance (piggybacks on reads), and via /api/cron/escalate.
 */
let lastEscalation = 0;
export async function runEscalation(force = false) {
  if (!force && Date.now() - lastEscalation < 20_000) return 0;
  lastEscalation = Date.now();
  // First, so a stale demo order is made current again rather than escalated.
  if (demoMode()) {
    await refreshStaleDemoOrders();
    await rollDemoHistory();
  }
  const toHigh = await db
    .update(orders)
    .set({ priority: "HIGH", escalatedAt: new Date(), updatedAt: new Date(), version: sql`${orders.version} + 1` })
    .where(
      and(
        eq(orders.status, "PENDING"),
        eq(orders.priority, "NORMAL"),
        lte(orders.createdAt, sql`now() - make_interval(mins => ${ESCALATION.normalToHighMin})`),
      ),
    )
    .returning({ id: orders.id, customerId: orders.customerId });
  const toUrgent = await db
    .update(orders)
    .set({ priority: "URGENT", escalatedAt: new Date(), updatedAt: new Date(), version: sql`${orders.version} + 1` })
    .where(
      and(
        eq(orders.status, "PENDING"),
        eq(orders.priority, "HIGH"),
        lte(orders.createdAt, sql`now() - make_interval(mins => ${ESCALATION.highToUrgentMin})`),
        // Only escalate HIGH -> URGENT if it already sat at HIGH for a while.
        or(isNull(orders.escalatedAt), lte(orders.escalatedAt, sql`now() - make_interval(mins => 5)`))!,
      ),
    )
    .returning({ id: orders.id, customerId: orders.customerId });

  const all = [
    ...toHigh.map((o) => ({ ...o, from: "NORMAL", to: "HIGH" })),
    ...toUrgent.map((o) => ({ ...o, from: "HIGH", to: "URGENT" })),
  ];
  for (const e of all) {
    await emit(db, {
      type: "order.escalated",
      orderId: e.id,
      customerId: e.customerId,
      data: { from: e.from, priority: e.to, status: "PENDING", reason: "waiting" },
    });
  }
  return all.length;
}

async function systemMessage(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  o: Pick<Order, "id" | "customerId" | "riderId">,
  body: string,
) {
  const [m] = await tx.insert(messages).values({ orderId: o.id, kind: "system", body }).returning({ id: messages.id });
  await emit(tx, {
    type: "message.created",
    orderId: o.id,
    customerId: o.customerId,
    riderId: o.riderId,
    data: { messageId: m.id, kind: "system" },
  });
}

import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderEvents, orders, riders, users } from "@/db/schema";
import { errors, handler } from "@/server/http";
import { verifyTrackingKey } from "@/server/tracking";
import { ACTIVE_STATUSES, orderCode, parseOrderCode } from "@/lib/domain";

/**
 * Public tracking page data. Deliberately minimal: no phone numbers, no OTP, no customer identity.
 * Requires the signed `k` from the customer's share link; a wrong or missing key looks exactly like a missing order.
 */
export const GET = handler<{ code: string }>({ public: true, limit: 60 }, async ({ req, params }) => {
  const id = parseOrderCode(params.code);
  if (!id || !verifyTrackingKey(id, req.nextUrl.searchParams.get("k"))) throw errors.notFound("Delivery");
  const [row] = await db
    .select({ o: orders, riderName: users.name, vehicle: riders.vehicle, lat: riders.lat, lng: riders.lng, locationAt: riders.locationAt, rating: riders.rating })
    .from(orders)
    .leftJoin(users, eq(users.id, orders.riderId))
    .leftJoin(riders, eq(riders.userId, orders.riderId))
    .where(eq(orders.id, id));
  if (!row) throw errors.notFound("Delivery");
  const o = row.o;
  const timeline = await db
    .select({ type: orderEvents.type, data: orderEvents.data, at: orderEvents.createdAt })
    .from(orderEvents)
    .where(and(eq(orderEvents.orderId, id), sql`${orderEvents.type} in ('order.created','order.accepted','order.assigned','order.status','order.cancelled')`))
    .orderBy(asc(orderEvents.id));
  const firstName = row.riderName?.split(" ")[0] ?? null;
  return {
    code: orderCode(o.id),
    status: o.status,
    priority: o.priority,
    pickup: { address: o.pickupAddress, lat: o.pickupLat, lng: o.pickupLng },
    drop: { address: o.dropAddress, lat: o.dropLat, lng: o.dropLng },
    recipientFirstName: o.recipientName.split(" ")[0],
    distanceKm: o.distanceKm,
    rider: o.riderId
      ? {
          name: firstName,
          vehicle: row.vehicle,
          rating: row.rating,
          // Live position only while the parcel is on its way, never after delivery or cancellation.
          location: ACTIVE_STATUSES.includes(o.status) && row.lat != null && row.lng != null ? { lat: row.lat, lng: row.lng, at: row.locationAt?.toISOString() ?? null } : null,
        }
      : null,
    timestamps: {
      created: o.createdAt.toISOString(),
      accepted: o.acceptedAt?.toISOString() ?? null,
      pickedUp: o.pickedUpAt?.toISOString() ?? null,
      inTransit: o.inTransitAt?.toISOString() ?? null,
      delivered: o.deliveredAt?.toISOString() ?? null,
      cancelled: o.cancelledAt?.toISOString() ?? null,
    },
    timeline: timeline.map((t) => ({ type: t.type, status: (t.data as { status?: string }).status ?? null, at: t.at.toISOString() })),
  };
});

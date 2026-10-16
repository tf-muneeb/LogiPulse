import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orders, ratings, riders } from "@/db/schema";
import { blendedRating } from "@/lib/domain";
import type { Session } from "@/lib/session";
import { emit } from "./events";
import { errors } from "./http";
import { notify } from "./notifications";

export type RatingDTO = { stars: number; comment: string | null; at: string; riderId: string };

/**
 * Customer rates the rider of a delivered order. One rating per order; sending it again
 * edits the existing one (people change their mind right after tapping a star).
 * The rider's published average is recomputed in the same transaction, so the number
 * on their profile can never drift from the rows it is derived from.
 */
export async function rateOrder(orderId: number, viewer: Session, stars: number, comment?: string) {
  const [o] = await db
    .select({ id: orders.id, customerId: orders.customerId, riderId: orders.riderId, status: orders.status })
    .from(orders)
    .where(eq(orders.id, orderId));
  if (!o) throw errors.notFound("Order");
  if (o.customerId !== viewer.sub) throw errors.notFound("Order");
  if (o.status !== "DELIVERED") throw errors.conflict("You can rate your rider once the parcel has been delivered.");
  if (!o.riderId) throw errors.conflict("This order had no rider to rate.");
  const riderId = o.riderId;
  const text = comment?.trim() || null;

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(ratings)
      .values({ orderId, customerId: viewer.sub, riderId, stars, comment: text })
      .onConflictDoUpdate({
        target: ratings.orderId,
        set: { stars, comment: text, updatedAt: new Date() },
      })
      .returning();

    // Lock the rider row first so two ratings landing together can't both read the same total.
    await tx.select({ userId: riders.userId }).from(riders).where(eq(riders.userId, riderId)).for("update");
    const [agg] = await tx
      .select({ sum: sql<number>`coalesce(sum(${ratings.stars}), 0)::int`, n: sql<number>`count(*)::int` })
      .from(ratings)
      .where(eq(ratings.riderId, riderId));
    await tx
      .update(riders)
      .set({ rating: blendedRating(agg.sum, agg.n), ratingCount: agg.n })
      .where(eq(riders.userId, riderId));

    await emit(tx, {
      type: "order.rated",
      orderId,
      actorId: viewer.sub,
      customerId: o.customerId,
      riderId,
      data: { stars, hasComment: !!text },
    });
    return { stars: row.stars, comment: row.comment, at: row.createdAt.toISOString(), riderId };
  }).then(async (saved) => {
    await notify({
      userId: riderId,
      type: "order.rated",
      title: `You were rated ${stars}★`,
      body: text ? `“${text}”` : `A customer rated delivery ${orderId} ${stars} out of 5.`,
      link: "/rider/earnings",
      orderId,
    });
    return saved;
  });
}

/** Ratings a rider has received, newest first, for their own earnings screen. */
export async function riderRatings(riderId: string, limit = 20) {
  const rows = await db
    .select({ stars: ratings.stars, comment: ratings.comment, createdAt: ratings.createdAt, orderId: ratings.orderId })
    .from(ratings)
    .where(eq(ratings.riderId, riderId))
    .orderBy(sql`${ratings.createdAt} desc`)
    .limit(limit);
  const [profile] = await db
    .select({ rating: riders.rating, ratingCount: riders.ratingCount })
    .from(riders)
    .where(eq(riders.userId, riderId));
  const breakdown = await db
    .select({ stars: ratings.stars, n: sql<number>`count(*)::int` })
    .from(ratings)
    .where(eq(ratings.riderId, riderId))
    .groupBy(ratings.stars);
  return {
    rating: profile?.rating ?? 0,
    count: profile?.ratingCount ?? 0,
    breakdown: Object.fromEntries(breakdown.map((b) => [b.stars, b.n])) as Record<string, number>,
    recent: rows.map((r) => ({ stars: r.stars, comment: r.comment, at: r.createdAt.toISOString(), orderId: r.orderId })),
  };
}

export async function getRating(orderId: number, customerId: string) {
  const [r] = await db
    .select({ stars: ratings.stars, comment: ratings.comment, createdAt: ratings.createdAt })
    .from(ratings)
    .where(and(eq(ratings.orderId, orderId), eq(ratings.customerId, customerId)));
  return r ? { stars: r.stars, comment: r.comment, at: r.createdAt.toISOString() } : null;
}

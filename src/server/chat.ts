import "server-only";
import { and, asc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { messages, orders, users } from "@/db/schema";
import type { Session } from "@/lib/session";
import { emit } from "./events";
import { errors } from "./http";
import { notify } from "./notifications";

async function loadChatOrder(orderId: number, viewer: Session) {
  const [o] = await db
    .select({ id: orders.id, customerId: orders.customerId, riderId: orders.riderId, status: orders.status })
    .from(orders)
    .where(eq(orders.id, orderId));
  if (!o) throw errors.notFound("Order");
  const isParty = viewer.sub === o.customerId || (o.riderId && viewer.sub === o.riderId);
  if (!isParty && viewer.role !== "admin") throw errors.notFound("Conversation");
  return o;
}

export async function listMessages(orderId: number, viewer: Session, afterId = 0) {
  const o = await loadChatOrder(orderId, viewer);
  const rows = await db
    .select({
      id: messages.id,
      body: messages.body,
      kind: messages.kind,
      senderId: messages.senderId,
      senderName: users.name,
      senderRole: users.role,
      createdAt: messages.createdAt,
      readAt: messages.readAt,
    })
    .from(messages)
    .leftJoin(users, eq(users.id, messages.senderId))
    .where(and(eq(messages.orderId, orderId), gt(messages.id, afterId)))
    .orderBy(asc(messages.id))
    .limit(300);

  // Opening the thread marks the other party's messages as read.
  if (viewer.role !== "admin") {
    await db
      .update(messages)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(messages.orderId, orderId),
          isNull(messages.readAt),
          eq(messages.kind, "text"),
          ne(messages.senderId, viewer.sub),
        ),
      );
  }

  return {
    canSend: canSend(o, viewer),
    items: rows.map((m) => ({ ...m, createdAt: m.createdAt.toISOString(), readAt: m.readAt?.toISOString() ?? null })),
  };
}

function canSend(o: { riderId: string | null; status: string; customerId: string }, viewer: Session) {
  if (!o.riderId) return false;
  if (o.status === "CANCELLED" || o.status === "DELIVERED") return false;
  return viewer.sub === o.customerId || viewer.sub === o.riderId;
}

export async function sendMessage(orderId: number, viewer: Session, body: string) {
  const o = await loadChatOrder(orderId, viewer);
  if (!o.riderId) throw errors.conflict("Chat opens once a rider accepts the order.");
  if (!canSend(o, viewer)) throw errors.conflict("This conversation is closed.");
  const riderId = o.riderId;
  const sent = await db.transaction(async (tx) => {
    const [m] = await tx.insert(messages).values({ orderId, senderId: viewer.sub, body, kind: "text" }).returning();
    await emit(tx, {
      type: "message.created",
      orderId,
      actorId: viewer.sub,
      customerId: o.customerId,
      riderId,
      data: { messageId: m.id, kind: "text" },
    });
    return { ...m, createdAt: m.createdAt.toISOString() };
  });

  // The recipient is whichever party did not write it.
  const recipient = viewer.sub === o.customerId ? riderId : o.customerId;
  const [sender] = await db.select({ name: users.name }).from(users).where(eq(users.id, viewer.sub));
  await notify({
    userId: recipient,
    type: "order.message",
    title: `Message from ${sender?.name?.split(" ")[0] ?? (viewer.sub === o.customerId ? "your customer" : "your rider")}`,
    body: body.length > 120 ? `${body.slice(0, 117)}…` : body,
    link: recipient === riderId ? `/rider/jobs/${orderId}?tab=chat` : `/customer/orders/${orderId}`,
    orderId,
  });
  return sent;
}

/** Unread counts per order for the viewer (badge on lists). */
export async function unreadCounts(viewer: Session) {
  const col = viewer.role === "rider" ? orders.riderId : orders.customerId;
  const rows = await db
    .select({ orderId: messages.orderId, n: sql<number>`count(*)::int` })
    .from(messages)
    .innerJoin(orders, eq(orders.id, messages.orderId))
    .where(
      and(eq(col, viewer.sub), isNull(messages.readAt), eq(messages.kind, "text"), ne(messages.senderId, viewer.sub)),
    )
    .groupBy(messages.orderId);
  return Object.fromEntries(rows.map((r) => [r.orderId, r.n]));
}

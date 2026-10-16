import "server-only";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { deviceTokens, notifications, type NotificationType } from "@/db/schema";
import { sendEmail } from "./email";
import { errors } from "./http";
import { pushEnabled, sendToTokens } from "./push";

/**
 * Every notification is recorded first and delivered second.
 *
 * That ordering is deliberate: the in-app bell reads the table, so someone who denied push
 * permission, or whose device token has gone stale, still sees exactly what happened. Push is
 * a delivery channel, not the record. Failures are stored on the row rather than thrown, so a
 * dead device can never roll back the business transaction that caused the notification.
 */
export type NotifyInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string;
  orderId?: number | null;
  data?: Record<string, unknown>;
  /** Send an email copy as well (approval decisions, where the driver may not be in the app). */
  email?: { subject: string; intro: string };
  to?: string | null;
};

export async function notify(input: NotifyInput) {
  const [row] = await db
    .insert(notifications)
    .values({
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
      orderId: input.orderId ?? null,
      data: input.data ?? {},
    })
    .returning({ id: notifications.id });

  // Delivery runs after the record exists; its outcome is written back onto the row.
  void deliver(row.id, input).catch((err) => console.error("[notify] delivery failed", err));
  return row.id;
}

async function deliver(notificationId: number, input: NotifyInput) {
  const result = await pushToUser(input.userId, {
    title: input.title,
    body: input.body,
    link: input.link,
    tag: input.orderId ? `order-${input.orderId}` : input.type,
    data: { type: input.type, notificationId: String(notificationId), orderId: input.orderId ? String(input.orderId) : "" },
  });
  await db
    .update(notifications)
    .set({ pushedAt: result.sent > 0 ? new Date() : null, pushResult: result.summary })
    .where(eq(notifications.id, notificationId));

  if (input.email && input.to) {
    await sendEmail({ to: input.to, subject: input.email.subject, intro: input.email.intro, link: input.link }).catch((err) =>
      console.error("[notify] email failed", err),
    );
  }
}

/** Fans one message out to every live device the person has registered. */
export async function pushToUser(userId: string, msg: { title: string; body: string; link: string; tag?: string; data?: Record<string, string> }) {
  if (!pushEnabled()) return { sent: 0, summary: "not_configured" };
  const rows = await db
    .select({ token: deviceTokens.token })
    .from(deviceTokens)
    .where(and(eq(deviceTokens.userId, userId), isNull(deviceTokens.disabledAt)));
  if (rows.length === 0) return { sent: 0, summary: "no_devices" };

  const results = await sendToTokens(
    rows.map((r) => r.token),
    msg,
  );
  const sent = results.filter((r) => r.ok).length;

  // A token FCM says is gone is retired; transient failures only count towards a threshold,
  // so one flaky send doesn't unsubscribe a working device.
  for (const r of results) {
    if (r.ok) {
      await db.update(deviceTokens).set({ failureCount: 0, lastSeenAt: new Date() }).where(eq(deviceTokens.token, r.token));
    } else if (r.unregistered) {
      await db.update(deviceTokens).set({ disabledAt: new Date() }).where(eq(deviceTokens.token, r.token));
    } else {
      await db
        .update(deviceTokens)
        .set({ failureCount: sql`${deviceTokens.failureCount} + 1`, disabledAt: sql`case when ${deviceTokens.failureCount} + 1 >= 5 then now() else null end` })
        .where(eq(deviceTokens.token, r.token));
    }
  }
  return { sent, summary: sent > 0 ? `sent_${sent}/${results.length}` : (results[0]?.error?.slice(0, 40) ?? "failed") };
}

/** Called by the browser after it obtains (or refreshes) an FCM registration token. */
export async function registerDevice(userId: string, token: string, userAgent?: string) {
  await db
    .insert(deviceTokens)
    .values({ userId, token, userAgent: userAgent ?? null })
    .onConflictDoUpdate({
      target: deviceTokens.token,
      // A shared machine can hand the same browser token to a different account; the token
      // follows whoever registered it last, so notifications never reach the previous person.
      set: { userId, userAgent: userAgent ?? null, lastSeenAt: new Date(), failureCount: 0, disabledAt: null },
    });
  return { ok: true };
}

export async function unregisterDevice(userId: string, token: string) {
  await db.delete(deviceTokens).where(and(eq(deviceTokens.userId, userId), eq(deviceTokens.token, token)));
  return { ok: true };
}

export async function listNotifications(userId: string, limit = 30) {
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.id))
    .limit(limit);
  return {
    items: rows.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      orderId: n.orderId,
      readAt: n.readAt?.toISOString() ?? null,
      pushedAt: n.pushedAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    })),
    unread: rows.filter((n) => !n.readAt).length,
  };
}

export async function markNotificationsRead(userId: string, id?: number) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), ...(id ? [eq(notifications.id, id)] : [])));
  return { ok: true };
}

/** Diagnostics for the notification settings panel: can this person actually be reached? */
export async function deviceSummary(userId: string) {
  const rows = await db.select().from(deviceTokens).where(eq(deviceTokens.userId, userId));
  return {
    pushConfigured: pushEnabled(),
    devices: rows.map((d) => ({
      id: d.id,
      userAgent: d.userAgent,
      createdAt: d.createdAt.toISOString(),
      lastSeenAt: d.lastSeenAt.toISOString(),
      disabled: !!d.disabledAt,
      failureCount: d.failureCount,
      tokenPreview: `${d.token.slice(0, 12)}…${d.token.slice(-6)}`,
    })),
  };
}

/** Sends a test notification to the caller's own devices, so the wiring can be proven end to end. */
export async function sendTestNotification(userId: string) {
  if (!pushEnabled()) throw errors.badRequest("Push isn't configured on this server (FIREBASE_SERVICE_ACCOUNT_* env vars).");
  const id = await notify({
    userId,
    type: "verification.submitted",
    title: "LogiPulse test notification",
    body: "If you can see this, push notifications are working on this device.",
    link: "/",
  });
  // The record is written synchronously; delivery is a moment behind it.
  await new Promise((r) => setTimeout(r, 1200));
  const [row] = await db.select({ pushResult: notifications.pushResult, pushedAt: notifications.pushedAt }).from(notifications).where(eq(notifications.id, id));
  return { id, pushResult: row?.pushResult ?? null, pushedAt: row?.pushedAt?.toISOString() ?? null };
}

/** Housekeeping: drop device rows that have been disabled for a month. */
export async function pruneDeadDevices() {
  const cutoff = new Date(Date.now() - 30 * 86_400_000);
  const gone = await db
    .delete(deviceTokens)
    .where(and(sql`${deviceTokens.disabledAt} is not null`, lt(deviceTokens.disabledAt, cutoff)))
    .returning({ id: deviceTokens.id });
  return gone.length;
}

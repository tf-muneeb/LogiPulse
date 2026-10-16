import "server-only";
import { desc, gt, asc } from "drizzle-orm";
import { db } from "@/db";
import { orderEvents, type Role } from "@/db/schema";
import type { Session } from "@/lib/session";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

export type EventType =
  | "order.created"
  | "order.accepted"
  | "order.released"
  | "order.status"
  | "order.arrived"
  | "order.cancelled"
  | "order.priority"
  | "order.escalated"
  | "order.assigned"
  | "message.created"
  | "order.rated"
  | "rider.online"
  | "rider.verification";

export type LiveEvent = {
  id: number;
  type: EventType;
  orderId: number | null;
  actorId: string | null;
  customerId: string | null;
  riderId: string | null;
  data: Record<string, unknown>;
  at: string;
};

/** Events that change the open request pool every rider should see. */
const POOL_EVENTS = new Set<EventType>([
  "order.created",
  "order.accepted",
  "order.assigned",
  "order.cancelled",
  "order.priority",
  "order.escalated",
]);

export async function emit(
  exec: Executor,
  e: {
    type: EventType;
    orderId?: number | null;
    actorId?: string | null;
    customerId?: string | null;
    riderId?: string | null;
    data?: Record<string, unknown>;
  },
) {
  await exec.insert(orderEvents).values({
    type: e.type,
    orderId: e.orderId ?? null,
    actorId: e.actorId ?? null,
    customerId: e.customerId ?? null,
    riderId: e.riderId ?? null,
    data: e.data ?? {},
  });
}

export function canSee(session: Pick<Session, "sub" | "role">, e: LiveEvent): boolean {
  const role: Role = session.role;
  if (role === "admin") return true;
  if (role === "customer") return e.customerId === session.sub;
  // Riders: their own jobs + changes to the shared pool of open requests.
  return e.riderId === session.sub || POOL_EVENTS.has(e.type);
}

// ---------------------------------------------------------------------------
// In-process event bus: ONE poller per server instance fans out to every open
// SSE connection on that instance. 10k connected dashboards = 1 query/second,
// not 10k. Swap the poller for Postgres LISTEN/NOTIFY or Redis pub/sub at scale.
// ---------------------------------------------------------------------------
/** `reset` means event ids started over (the table was re-seeded): listeners should resync. */
type Listener = (events: LiveEvent[], reset?: boolean) => void;

class EventBus {
  private listeners = new Set<Listener>();
  private cursor: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private polling = false;
  private emptyPolls = 0;

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    if (!this.timer) this.schedule(0);
    return () => {
      this.listeners.delete(fn);
    };
  }

  get size() {
    return this.listeners.size;
  }

  private schedule(ms: number) {
    this.timer = setTimeout(() => void this.tick(), ms);
  }

  private async tick() {
    if (this.listeners.size === 0) {
      this.timer = null;
      // Start from "now" next time instead of replaying everything that happened while idle.
      this.cursor = null;
      return;
    }
    if (!this.polling) {
      this.polling = true;
      try {
        if (this.cursor === null) this.cursor = await latestEventId();
        const rows = await readEventsSince(this.cursor, 500);
        if (rows.length) {
          this.emptyPolls = 0;
          this.cursor = rows[rows.length - 1].id;
          for (const l of this.listeners) l(rows);
        } else if (++this.emptyPolls % 5 === 0) {
          // Re-seeding while dashboards are open restarts the id sequence below our cursor,
          // which would silence the stream until ids caught up. Detect it and start over.
          const latest = await latestEventId();
          if (latest < this.cursor) {
            this.cursor = latest;
            for (const l of this.listeners) l([], true);
          }
        }
      } catch (err) {
        console.error("[events] poll failed", err);
      } finally {
        this.polling = false;
      }
    }
    this.schedule(900);
  }
}

const g = globalThis as unknown as { __lpBus?: EventBus };
export const bus = g.__lpBus ?? (g.__lpBus = new EventBus());

export async function latestEventId() {
  const [row] = await db.select({ id: orderEvents.id }).from(orderEvents).orderBy(desc(orderEvents.id)).limit(1);
  return row?.id ?? 0;
}

export async function readEventsSince(cursor: number, limit = 200): Promise<LiveEvent[]> {
  const rows = await db
    .select()
    .from(orderEvents)
    .where(gt(orderEvents.id, cursor))
    .orderBy(asc(orderEvents.id))
    .limit(limit);
  return rows.map(toLive);
}

export function toLive(r: typeof orderEvents.$inferSelect): LiveEvent {
  return {
    id: r.id,
    type: r.type as EventType,
    orderId: r.orderId,
    actorId: r.actorId,
    customerId: r.customerId,
    riderId: r.riderId,
    data: r.data,
    at: r.createdAt.toISOString(),
  };
}

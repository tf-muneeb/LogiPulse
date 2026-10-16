"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { orderCode, STATUS_LABEL, type OrderStatus } from "@/lib/domain";
import type { LiveEvent } from "./types";

type LiveState = "connecting" | "live" | "offline";
type Listener = (e: LiveEvent) => void;

const LiveCtx = createContext<{ state: LiveState; subscribe: (l: Listener) => () => void; lastEventAt: number | null }>({
  state: "connecting",
  subscribe: () => () => {},
  lastEventAt: null,
});

export const useLive = () => useContext(LiveCtx);

/** Subscribe to raw live events from any component. */
export function useLiveEvent(fn: Listener) {
  const { subscribe } = useLive();
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => subscribe((e) => ref.current(e)), [subscribe]);
}

/**
 * One EventSource per tab. Incoming events invalidate exactly the cached queries
 * they affect, so every dashboard re-renders from fresh server data within ~1s.
 * If the stream drops, the browser reconnects with Last-Event-ID (lossless) and
 * queries keep polling slowly in the background as a safety net.
 */
export function LiveProvider({ me, children }: { me: { id: string; role: string } | null; children: ReactNode }) {
  const qc = useQueryClient();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  const [state, setState] = useState<LiveState>("connecting");
  const [lastEventAt, setLastEventAt] = useState<number | null>(null);
  const listeners = useRef(new Set<Listener>());
  const pending = useRef(new Set<string>());
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  const subscribe = useCallback((l: Listener) => {
    listeners.current.add(l);
    return () => {
      listeners.current.delete(l);
    };
  }, []);

  // Reconnect only when the signed-in person changes, not every time their profile refetches
  // (a fresh EventSource starts without Last-Event-ID, so events in the gap would be lost).
  const myId = me?.id;
  const myRole = me?.role;
  useEffect(() => {
    if (!myId || !myRole) return;
    const me = { id: myId, role: myRole };
    const queued = pending.current;
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const invalidate = (key: string) => {
      pending.current.add(key);
      if (flushTimer.current) return;
      flushTimer.current = setTimeout(() => {
        flushTimer.current = null;
        const keys = [...pending.current];
        pending.current.clear();
        for (const k of keys) void qc.invalidateQueries({ queryKey: JSON.parse(k) });
      }, 250);
    };

    const handle = (e: LiveEvent) => {
      setLastEventAt(Date.now());
      for (const l of listeners.current) l(e);
      // Anything the server records a notification for also shows up in the bell.
      invalidate(JSON.stringify(["notifications"]));
      if (e.type === "message.created") {
        if (e.orderId) invalidate(JSON.stringify(["messages", e.orderId]));
        invalidate(JSON.stringify(["unread"]));
      } else if (e.type === "rider.online") {
        // Ops can take a rider offline (suspension): refresh their own online toggle.
        if (e.riderId === me.id) invalidate(JSON.stringify(["me"]));
      } else if (e.type === "rider.verification") {
        // An approval decides whether this rider may work at all, so the shell needs it at once.
        if (e.riderId === me.id) invalidate(JSON.stringify(["me"]));
        invalidate(JSON.stringify(["rider"]));
      } else {
        invalidate(JSON.stringify(["orders"]));
        invalidate(JSON.stringify(["nearby"]));
        if (e.orderId) invalidate(JSON.stringify(["order", e.orderId]));
        invalidate(JSON.stringify(["rider"]));
      }
      if (me.role === "admin") {
        invalidate(JSON.stringify(["admin"]));
      }
      notify(e);
    };

    const notify = (e: LiveEvent) => {
      if (e.actorId === me.id) return;
      if (e.type === "rider.verification" && e.riderId === me.id) {
        const status = (e.data as { status?: string; note?: string }).status;
        if (status === "verified") toast.success("You're verified. You can go online now.");
        else if (status === "rejected") toast.error("Your documents were rejected", { description: (e.data as { note?: string }).note ?? "Open Verify to see why." });
        return;
      }
      if (!e.orderId) return;
      const code = orderCode(e.orderId);
      const onOrderPage = pathRef.current?.endsWith(`/${e.orderId}`);
      const d = e.data as { status?: OrderStatus; riderName?: string; priority?: string; kind?: string; from?: string };
      // Ids match the ones the push handler uses, so the two channels can't double up.
      const id = (type: string) => ({ id: `${type}:${e.orderId}` });
      if (me.role === "customer") {
        if (e.type === "order.accepted" || e.type === "order.assigned")
          toast.success(`${d.riderName ?? "A rider"} is on the way to pickup`, { description: code, ...id("order.accepted") });
        else if (e.type === "order.arrived")
          toast.info(`Your rider has arrived at the ${(e.data as { at?: string }).at === "pickup" ? "pickup point" : "drop-off"}`, { description: code, ...id("order.arrived") });
        else if (e.type === "order.status" && d.status)
          toast(`${code}: ${STATUS_LABEL[d.status]}`, id(d.status === "DELIVERED" ? "order.delivered" : "order.picked_up"));
        else if (e.type === "order.released") toast(`${code}: finding you another rider`);
        else if (e.type === "order.cancelled") toast(`${code} was cancelled`, id("order.cancelled"));
        else if (e.type === "message.created" && d.kind === "text" && !onOrderPage)
          toast("New message from your rider", { description: code, ...id("order.message") });
      } else if (me.role === "rider") {
        if (e.type === "order.created" && d.priority === "URGENT") toast.warning("New urgent request", { description: code });
        else if (e.type === "order.rated" && e.riderId === me.id) toast.success(`A customer rated you ${(e.data as { stars?: number }).stars ?? ""}★`, { description: code });
        else if (e.type === "order.assigned" && e.riderId === me.id) toast.success(`Operations assigned you ${code}`);
        else if (e.type === "order.cancelled" && e.riderId === me.id) toast.error(`${code} was cancelled by ${(e.data as { by?: string }).by === "admin" ? "operations" : "the customer"}`);
        else if (e.type === "order.priority" && e.riderId === me.id) toast(`${code} priority changed to ${d.priority}`);
        else if (e.type === "message.created" && d.kind === "text" && e.riderId === me.id && !onOrderPage)
          toast("New message from customer", { description: code, ...id("order.message") });
      }
    };

    const connect = () => {
      if (closed) return;
      setState((s) => (s === "live" ? s : "connecting"));
      es = new EventSource("/api/stream");
      es.addEventListener("open", () => setState("live"));
      es.addEventListener("ready", () => setState("live"));
      // The server's event history was reset (re-seed): we may have missed changes, so refetch everything.
      es.addEventListener("sync", () => void qc.invalidateQueries());
      es.addEventListener("change", (msg) => {
        try {
          handle(JSON.parse((msg as MessageEvent).data));
        } catch {}
      });
      es.addEventListener("error", () => {
        setState("offline");
        // EventSource auto-retries; if the server closed it for good, reopen ourselves.
        if (es?.readyState === EventSource.CLOSED) {
          es.close();
          retry = setTimeout(connect, 3000);
        }
      });
    };
    connect();

    const onVisible = () => {
      if (document.visibilityState === "visible") void qc.invalidateQueries();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      closed = true;
      es?.close();
      if (retry) clearTimeout(retry);
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flushTimer.current = null;
      queued.clear();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [myId, myRole, qc]);

  return <LiveCtx.Provider value={{ state, subscribe, lastEventAt }}>{children}</LiveCtx.Provider>;
}

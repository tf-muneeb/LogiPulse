"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import type {
  AdminVerification,
  ChatMessage,
  DeviceSummary,
  NotificationFeed,
  CustomerRow,
  Earnings,
  FeedItem,
  Me,
  NearbyOrder,
  Order,
  OrderDetail,
  Overview,
  RiderRatings,
  RiderRow,
  RouteInfo,
  Verification,
} from "./types";

export const qk = {
  me: ["me"] as const,
  orders: ["orders"] as const,
  adminOrders: (f: object) => ["orders", "admin", f] as const,
  order: (id: number) => ["order", id] as const,
  messages: (id: number) => ["messages", id] as const,
  nearby: (f: object) => ["nearby", f] as const,
  overview: ["admin", "overview"] as const,
  feed: ["admin", "feed"] as const,
  riders: ["admin", "riders"] as const,
  customers: ["admin", "customers"] as const,
  earnings: ["rider", "earnings"] as const,
  verification: ["rider", "verification"] as const,
  riderVerification: (id: string) => ["admin", "verification", id] as const,
  notifications: ["notifications"] as const,
  devices: ["notifications", "devices"] as const,
  unread: ["unread"] as const,
  route: (k: string) => ["route", k] as const,
};

const noopSubscribe = () => () => {};

/**
 * A shared ticking clock. "Updated 40 s ago" has to keep being true without re-fetching, and
 * reading it through an external store keeps render pure (no `Date.now()` during render).
 * One interval serves every subscriber, and it stops when the last one unmounts.
 */
const clock = {
  now: 0,
  listeners: new Set<() => void>(),
  timer: null as ReturnType<typeof setInterval> | null,
  subscribe(fn: () => void) {
    clock.listeners.add(fn);
    if (!clock.timer) {
      clock.now = Date.now();
      clock.timer = setInterval(() => {
        clock.now = Date.now();
        clock.listeners.forEach((l) => l());
      }, 15_000);
    }
    return () => {
      clock.listeners.delete(fn);
      if (clock.listeners.size === 0 && clock.timer) {
        clearInterval(clock.timer);
        clock.timer = null;
      }
    };
  },
};

/** Current time, refreshed every 15 s. Returns 0 during server render and first paint. */
export function useNow() {
  return useSyncExternalStore(
    clock.subscribe,
    () => clock.now,
    () => 0,
  );
}
/** False while React is hydrating server HTML, true afterwards (and on every client-side render). */
export function useHydrated() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export function useMe() {
  const query = useQuery({ queryKey: qk.me, queryFn: () => api<{ user: Me }>("/api/auth/me").then((r) => r.user), staleTime: 60_000 });
  // The shell fetches `me` as soon as it hydrates; on slower devices the page below can still be
  // hydrating when the answer lands. Reading it then would render e.g. "Online" over the server's
  // "Offline" and break hydration, so hide it until this component has hydrated (one extra render).
  const hydrated = useHydrated();
  return hydrated ? query : ({ ...query, data: undefined } as typeof query);
}

export function useMyOrders() {
  return useQuery({
    queryKey: qk.orders,
    queryFn: () => api<{ items: Order[] }>("/api/orders").then((r) => r.items),
    refetchInterval: 30_000,
  });
}

export function useOrder(id: number, opts: { poll?: number } = {}) {
  return useQuery({
    queryKey: qk.order(id),
    queryFn: () => api<{ order: OrderDetail }>(`/api/orders/${id}`).then((r) => r.order),
    refetchInterval: opts.poll,
    enabled: Number.isFinite(id) && id > 0,
  });
}

export type AdminFilter = { status: string; priority: string; q: string; page: number };
export function useAdminOrders(f: AdminFilter) {
  const qs = new URLSearchParams({ status: f.status, priority: f.priority, page: String(f.page), pageSize: "25", ...(f.q ? { q: f.q } : {}) });
  return useQuery({
    queryKey: qk.adminOrders(f),
    queryFn: () => api<{ items: Order[]; total: number; page: number; pageSize: number }>(`/api/orders?${qs}`),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export type NearbyFilter = { lat: number; lng: number; radius: number; priority: string; sort: string };
export function useNearby(f: NearbyFilter | null) {
  return useQuery({
    queryKey: qk.nearby(f ?? {}),
    queryFn: () =>
      api<{ items: NearbyOrder[] }>(
        `/api/orders/nearby?${new URLSearchParams({ lat: String(f!.lat), lng: String(f!.lng), radius: String(f!.radius), priority: f!.priority, sort: f!.sort })}`,
      ).then((r) => r.items),
    enabled: !!f,
    placeholderData: keepPreviousData,
    refetchInterval: 20_000,
  });
}

export function useMessages(orderId: number, enabled = true) {
  return useQuery({
    queryKey: qk.messages(orderId),
    queryFn: () => api<{ items: ChatMessage[]; canSend: boolean }>(`/api/orders/${orderId}/messages`),
    enabled,
    refetchInterval: 15_000,
  });
}

export function useUnread(enabled = true) {
  return useQuery({
    queryKey: qk.unread,
    queryFn: () => api<{ counts: Record<string, number> }>("/api/unread").then((r) => r.counts),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useOverview() {
  return useQuery({ queryKey: qk.overview, queryFn: () => api<Overview>("/api/admin/overview"), refetchInterval: 15_000 });
}
export function useFeed() {
  return useQuery({ queryKey: qk.feed, queryFn: () => api<{ items: FeedItem[] }>("/api/admin/feed").then((r) => r.items), refetchInterval: 30_000 });
}
export function useRiders() {
  return useQuery({ queryKey: qk.riders, queryFn: () => api<{ items: RiderRow[] }>("/api/admin/riders").then((r) => r.items), refetchInterval: 15_000 });
}
export function useCustomers() {
  return useQuery({ queryKey: qk.customers, queryFn: () => api<{ items: CustomerRow[] }>("/api/admin/customers").then((r) => r.items) });
}
export function useEarnings() {
  return useQuery({
    queryKey: qk.earnings,
    queryFn: () => api<{ earnings: Earnings; ratings: RiderRatings }>("/api/rider/me"),
  });
}

/** The signed-in rider's own onboarding state (documents + where the review stands). */
export function useVerification(enabled = true) {
  return useQuery({
    queryKey: qk.verification,
    queryFn: () => api<{ verification: Verification }>("/api/rider/verification").then((r) => r.verification),
    enabled,
  });
}

/** One driver's full application, for the operations review drawer. */
export function useRiderVerification(riderId: string | null) {
  return useQuery({
    queryKey: qk.riderVerification(riderId ?? ""),
    queryFn: () => api<AdminVerification>(`/api/admin/riders/${riderId}/verification`),
    enabled: !!riderId,
  });
}

/** In-app notification feed. Backs the bell, and works even where push is denied. */
export function useNotifications(enabled = true) {
  return useQuery({
    queryKey: qk.notifications,
    queryFn: () => api<NotificationFeed>("/api/notifications"),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useDevices(enabled = true) {
  return useQuery({ queryKey: qk.devices, queryFn: () => api<DeviceSummary>("/api/notifications/devices"), enabled });
}

export function useRoute(from?: { lat: number; lng: number } | null, to?: { lat: number; lng: number } | null) {
  const k = from && to ? `${from.lat.toFixed(4)},${from.lng.toFixed(4)}>${to.lat.toFixed(4)},${to.lng.toFixed(4)}` : "";
  return useQuery({
    queryKey: qk.route(k),
    queryFn: () =>
      api<{ route: RouteInfo }>(
        `/api/route?${new URLSearchParams({ fromLat: String(from!.lat), fromLng: String(from!.lng), toLat: String(to!.lat), toLng: String(to!.lng) })}`,
      ).then((r) => r.route),
    enabled: !!k,
    staleTime: 10 * 60_000,
    retry: false,
  });
}

/** Mutation with toast feedback and cache invalidation for anything order-related. */
export function useAction<TVars, TRes = unknown>(
  fn: (v: TVars) => Promise<TRes>,
  opts: { success?: string | ((r: TRes, v: TVars) => string); onSuccess?: (r: TRes, v: TVars) => void; silent?: boolean } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      if (opts.success) toast.success(typeof opts.success === "function" ? opts.success(r, v) : opts.success);
      opts.onSuccess?.(r, v);
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["order"] });
      void qc.invalidateQueries({ queryKey: ["nearby"] });
      void qc.invalidateQueries({ queryKey: ["admin"] });
      void qc.invalidateQueries({ queryKey: ["rider"] });
    },
    onError: (e) => {
      if (!opts.silent) toast.error(errorMessage(e));
    },
  });
}

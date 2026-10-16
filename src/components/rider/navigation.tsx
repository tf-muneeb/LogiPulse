"use client";

import {
  ArrowLeft,
  CheckCircle,
  Crosshair,
  Flag,
  MapPin,
  NavigationArrow,
  Phone,
  Package,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/app/order-bits";
import { LiveMap, type MapMarker, type MapRoute } from "@/components/map/live-map";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { api } from "@/lib/client/api";
import { useAction, useOrder, useRoute } from "@/lib/client/hooks";
import type { OrderDetail } from "@/lib/client/types";
import { RIDER_ACTION_LABEL, RIDER_NEXT, parseOrderCode } from "@/lib/domain";
import { timeAgo } from "@/lib/format";
import { formatKm, haversineKm, pathDistances } from "@/lib/geo";
import { useRiderLocation } from "./rider-location";

/**
 * Turn-by-turn style navigation for the active leg of a delivery.
 *
 * Before pickup the destination is the pickup point; after it, the drop-off — the screen
 * switches on its own when the status changes, so the driver never re-picks a destination.
 * The route is a real road route from the Directions API (the same source the customer's ETA
 * uses), redrawn as the driver moves rather than a straight line between two pins. Handing off
 * to Google Maps for voice guidance is one tap away, with the destination prefilled.
 */
export function RiderNavigation() {
  const { id } = useParams<{ id: string }>();
  const orderId = parseOrderCode(id ?? "");
  const { data: order, isLoading, error } = useOrder(orderId ?? 0, { poll: 8000 });

  if (error || !orderId) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="panel">
          <EmptyState
            icon={<X size={22} />}
            title="Delivery not found"
            body="It may have been reassigned or cancelled."
            action={
              <Link href="/rider/jobs">
                <Button>My jobs</Button>
              </Link>
            }
          />
        </div>
      </div>
    );
  }
  if (isLoading || !order) {
    return (
      <div className="px-4 py-6">
        <Skeleton className="h-[60dvh] rounded-[14px]" />
      </div>
    );
  }
  return <NavView order={order} />;
}

function NavView({ order: o }: { order: OrderDetail }) {
  const router = useRouter();
  const { position, source, gpsError, startGps } = useRiderLocation();

  const beforePickup = o.status === "ACCEPTED";
  const target = beforePickup ? o.pickup : o.drop;
  const next = RIDER_NEXT[o.status];
  const finished = o.status === "DELIVERED" || o.status === "CANCELLED";

  // Snap to ~100 m so a moving driver doesn't trigger a Directions call every few seconds;
  // each snap crossing is effectively a route recalculation.
  const snapped = position ? { lat: Math.round(position.lat * 1000) / 1000, lng: Math.round(position.lng * 1000) / 1000 } : null;
  const { data: route, isFetching, isError, dataUpdatedAt } = useRoute(finished ? null : snapped, finished ? null : target);

  const straightKm = position ? haversineKm(position, target) : null;
  // The road distance is authoritative; the straight line is the honest fallback when
  // Directions is unavailable, and it is labelled as such rather than passed off as a route.
  const remainingKm = route?.distanceKm ?? straightKm;
  const etaMin = route?.durationMin ?? null;
  // Clocked from when the route was fetched, which keeps this render pure and the number honest.
  const arrival = etaMin != null && dataUpdatedAt ? new Date(dataUpdatedAt + etaMin * 60_000) : null;

  const advance = useAction((v: { to: string }) => api(`/api/orders/${o.id}/status`, { method: "POST", json: v }), {
    success: (_r, v) => (v.to === "PICKED_UP" ? "Pickup confirmed. Navigating to the drop-off." : "Status updated"),
  });
  const arrived = useAction(() => api(`/api/orders/${o.id}/arrived`, { method: "POST" }), {
    success: "The customer has been told you're here",
  });

  const markers = useMemo<MapMarker[]>(() => {
    const m: MapMarker[] = [
      { id: "target", kind: beforePickup ? "pickup" : "drop", lat: target.lat, lng: target.lng, label: beforePickup ? "Pickup" : "Drop-off" },
    ];
    // The other end of the trip stays visible, dimmed, so the driver keeps the whole shape in view.
    const other = beforePickup ? o.drop : o.pickup;
    m.push({ id: "other", kind: beforePickup ? "drop" : "pickup", lat: other.lat, lng: other.lng, label: beforePickup ? "Then drop-off" : "Picked up", dim: true });
    if (position) m.push({ id: "me", kind: "me", lat: position.lat, lng: position.lng, label: "You", active: true });
    return m;
  }, [beforePickup, target, o.drop, o.pickup, position]);

  const routes = useMemo<MapRoute[]>(() => {
    if (route?.path?.length) return [{ id: "leg", path: route.path, tone: "accent" }];
    // No road route: show the direct line dashed, which reads as "not a route".
    if (position) return [{ id: "direct", path: [position, target], dashed: true, tone: "muted" }];
    return [];
  }, [route, position, target]);

  const progress = useMemo(() => {
    if (!route?.path?.length || !position) return 0;
    const cum = pathDistances(route.path);
    const total = cum[cum.length - 1];
    return total > 0 ? Math.max(0, Math.min(1, 1 - (remainingKm ?? total) / total)) : 0;
  }, [route, position, remainingKm]);

  if (finished) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="panel">
          <EmptyState
            icon={<CheckCircle size={22} weight="fill" />}
            title={o.status === "DELIVERED" ? "Delivery complete" : "This delivery was cancelled"}
            body={o.status === "DELIVERED" ? "Nothing left to navigate to." : "No navigation needed."}
            action={
              <Link href={`/rider/jobs/${o.id}`}>
                <Button variant="primary">Back to the job</Button>
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-[calc(100dvh-56px)] flex-col lg:h-dvh">
      <LiveMap
        markers={markers}
        routes={routes}
        className="absolute inset-0"
        fitKey={`${o.status}:${route?.path?.length ?? 0}:${position ? "me" : "no-me"}`}
        padding={{ top: 150, right: 60, bottom: 300, left: 60 }}
      />

      {/* Next instruction */}
      <div className="pointer-events-none relative z-10 p-3 sm:p-4">
        <div className="pointer-events-auto flex items-center gap-3 rounded-[14px] border border-line bg-surface/95 p-3 shadow-lg backdrop-blur">
          <Link href={`/rider/jobs/${o.id}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-muted hover:bg-surface-3 hover:text-ink" aria-label="Back to the job">
            <ArrowLeft size={18} />
          </Link>
          <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", beforePickup ? "bg-ink text-bg" : "bg-accent text-accent-ink")}>
            {beforePickup ? <Package size={19} weight="fill" /> : <Flag size={19} weight="fill" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] text-muted">{beforePickup ? "Next stop · pickup" : "Next stop · drop-off"}</p>
            <p className="truncate text-[14px] font-semibold text-ink">{target.address}</p>
          </div>
          <StatusBadge status={o.status} />
        </div>

        <AnimatePresence>
          {(gpsError || isError) && (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pointer-events-auto mt-2">
              <div className="flex items-center gap-2 rounded-[12px] border border-high-line bg-high-soft px-3 py-2 text-[12.5px] text-high shadow-md">
                <WarningCircle size={15} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  {gpsError ? gpsError : "Road routing is unavailable right now — showing the direct line and straight-line distance."}
                </span>
                {gpsError && (
                  <Button size="sm" variant="ghost" onClick={startGps}>
                    Retry GPS
                  </Button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="flex-1" />

      {/* Trip panel */}
      <div className="relative z-10 p-3 sm:p-4">
        <div className="rounded-[16px] border border-line bg-surface/97 shadow-lg backdrop-blur">
          <div className="h-1 overflow-hidden rounded-t-[16px] bg-surface-3">
            <motion.span className="block h-full bg-accent-strong" initial={false} animate={{ width: `${progress * 100}%` }} transition={{ ease: "linear", duration: 0.6 }} />
          </div>

          <div className="grid grid-cols-3 divide-x divide-line border-b border-line">
            <Metric label="Remaining" value={remainingKm != null ? formatKm(remainingKm) : "—"} hint={route ? "by road" : "direct line"} />
            <Metric label="ETA" value={etaMin != null ? `${etaMin} min` : "—"} hint={arrival ? arrival.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : isFetching ? "calculating" : "no route"} />
            <Metric label="Trip" value={formatKm(o.distanceKm)} hint={`${o.packageSize} · ${o.weightKg} kg`} />
          </div>

          <div className="flex flex-wrap items-center gap-2 p-3">
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${target.lat},${target.lng}&travelmode=driving${position ? `&origin=${position.lat},${position.lng}` : ""}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13.5px] font-medium text-ink shadow-sm hover:bg-surface-2"
            >
              <NavigationArrow size={16} weight="fill" /> Voice guidance
            </a>
            <Button variant="secondary" className="h-11" loading={arrived.isPending} onClick={() => arrived.mutate(undefined)}>
              <MapPin size={15} /> I&apos;ve arrived
            </Button>
            {o.recipient.phone && !beforePickup && (
              <a href={`tel:${o.recipient.phone.replace(/\s/g, "")}`} className="grid h-11 w-11 place-items-center rounded-[10px] border border-line text-ink hover:bg-surface-2" aria-label="Call recipient">
                <Phone size={16} />
              </a>
            )}
            {next && (
              <Button
                variant="accent"
                size="lg"
                className="h-11 w-full sm:w-auto"
                loading={advance.isPending}
                onClick={() => {
                  if (next === "DELIVERED") {
                    // The delivery code is entered on the job screen, where the keypad lives.
                    router.push(`/rider/jobs/${o.id}`);
                    toast("Enter the recipient's delivery code to finish");
                  } else advance.mutate({ to: next });
                }}
              >
                {RIDER_ACTION_LABEL[o.status]}
              </Button>
            )}
          </div>

          <p className="flex items-center gap-1.5 border-t border-line px-3 py-2 text-[11px] text-faint">
            <Crosshair size={12} />
            {source === "gps" ? "Live GPS" : source === "sim" ? "Simulated drive" : "Approximate position"}
            {route && dataUpdatedAt ? ` · route updated ${timeAgo(new Date(dataUpdatedAt).toISOString())}` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="px-3 py-2.5 text-center">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-0.5 font-mono text-[18px] font-medium tracking-tight text-ink tnum">{value}</p>
      {hint && <p className="text-[10.5px] text-faint">{hint}</p>}
    </div>
  );
}

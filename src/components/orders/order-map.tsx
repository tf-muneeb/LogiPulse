"use client";

import { useMemo } from "react";
import { LiveMap, type MapMarker, type MapRoute } from "@/components/map/live-map";
import { useRoute } from "@/lib/client/hooks";
import type { Order } from "@/lib/client/types";
import type { LatLng } from "@/lib/geo";

type Props = {
  order: Pick<Order, "status" | "pickup" | "drop"> & { rider: { name: string; location: { lat: number; lng: number } | null } | null };
  /** Override where the rider marker is drawn (e.g. the rider's own GPS). */
  riderPosition?: LatLng | null;
  className?: string;
  riderLabel?: string;
  selfIsRider?: boolean;
};

/**
 * Route-aware order map: before pickup it shows rider → pickup (dashed) and pickup → drop-off;
 * after pickup it shows the live leg rider → drop-off. Returns the active leg's ETA.
 */
export function useOrderLegs(order: Props["order"], riderPosition?: LatLng | null) {
  const rider = riderPosition ?? order.rider?.location ?? null;
  const beforePickup = order.status === "ACCEPTED";
  const enRoute = order.status === "PICKED_UP" || order.status === "IN_TRANSIT";
  const trip = useRoute(order.pickup, order.drop);
  const approach = useRoute(beforePickup && rider ? roundPos(rider) : null, beforePickup ? order.pickup : null);
  const delivery = useRoute(enRoute && rider ? roundPos(rider) : null, enRoute ? order.drop : null);
  return { rider, trip: trip.data, approach: approach.data, delivery: delivery.data, beforePickup, enRoute };
}

// Snap to ~100 m so a moving rider doesn't trigger a Directions call every few seconds.
const roundPos = (p: LatLng) => ({ lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 });

export function OrderMap({ order, riderPosition, className, riderLabel, selfIsRider }: Props) {
  const legs = useOrderLegs(order, riderPosition);
  const showRider = !!legs.rider && (legs.beforePickup || legs.enRoute);

  const markers = useMemo<MapMarker[]>(() => {
    const m: MapMarker[] = [];
    if (order.status !== "PICKED_UP" && order.status !== "IN_TRANSIT" && order.status !== "DELIVERED")
      m.push({ id: "pickup", kind: "pickup", lat: order.pickup.lat, lng: order.pickup.lng, label: "Pickup" });
    else m.push({ id: "pickup", kind: "pickup", lat: order.pickup.lat, lng: order.pickup.lng, label: "Picked up", dim: true });
    m.push({ id: "drop", kind: "drop", lat: order.drop.lat, lng: order.drop.lng, label: order.status === "DELIVERED" ? "Delivered" : "Drop-off" });
    if (showRider && legs.rider)
      m.push({ id: "rider", kind: selfIsRider ? "me" : "rider", lat: legs.rider.lat, lng: legs.rider.lng, label: riderLabel ?? order.rider?.name.split(" ")[0], active: true });
    return m;
  }, [order, legs.rider, showRider, riderLabel, selfIsRider]);

  const routes = useMemo<MapRoute[]>(() => {
    const r: MapRoute[] = [];
    if (legs.enRoute && legs.delivery?.path) r.push({ id: "delivery", path: legs.delivery.path });
    else if (legs.trip?.path) r.push({ id: "trip", path: legs.trip.path, tone: order.status === "DELIVERED" || order.status === "CANCELLED" ? "muted" : "ink" });
    if (legs.beforePickup && legs.approach?.path) r.push({ id: "approach", path: legs.approach.path, dashed: true });
    return r;
  }, [legs, order.status]);

  // Re-fit when the phase changes, not on every rider move.
  const fitKey = `${order.status}:${showRider}:${routes.map((r) => r.id).join(",")}`;
  return <LiveMap markers={markers} routes={routes} className={className} fitKey={fitKey} padding={{ top: 70, right: 50, bottom: 50, left: 50 }} />;
}

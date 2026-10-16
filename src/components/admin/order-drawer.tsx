"use client";

import { Prohibit, Star, UserCirclePlus } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { PriorityBadge, StatusBadge } from "@/components/app/order-bits";
import { OrderMap } from "@/components/orders/order-map";
import { OrderTimeline } from "@/components/orders/order-timeline";
import { RouteSummary } from "@/components/orders/route-summary";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { api } from "@/lib/client/api";
import { useAction, useOrder, useRiders } from "@/lib/client/hooks";
import type { OrderDetail } from "@/lib/client/types";
import { MAX_ACTIVE_JOBS_PER_RIDER, orderCode, PRIORITY_LABEL, type Priority } from "@/lib/domain";
import { pkr, timeAgo } from "@/lib/format";
import { formatKm, haversineKm } from "@/lib/geo";

export function OrderDrawer({ orderId, onClose }: { orderId: number | null; onClose: () => void }) {
  return (
    <Dialog open={!!orderId} onOpenChange={(o) => !o && onClose()}>
      {orderId && (
        <DialogContent side="right" title={orderCode(orderId)} description="Order details and dispatch controls">
          <Body id={orderId} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function Body({ id }: { id: number }) {
  const { data: o, isLoading, error } = useOrder(id);
  if (error) return <p className="p-5 text-sm text-urgent">{(error as Error).message}</p>;
  if (isLoading || !o)
    return (
      <div className="space-y-4 p-5">
        <Skeleton className="h-48 w-full rounded-[12px]" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  return <Detail o={o} />;
}

function Detail({ o }: { o: OrderDetail }) {
  const closed = o.status === "DELIVERED" || o.status === "CANCELLED";
  const setPriority = useAction((p: Priority) => api(`/api/orders/${o.id}/priority`, { method: "PATCH", json: { priority: p } }), {
    success: (_, p) => `${o.code} set to ${PRIORITY_LABEL[p].toLowerCase()} priority`,
  });
  const cancel = useAction(() => api(`/api/orders/${o.id}/cancel`, { method: "POST", json: { reason: "Cancelled by operations" } }), {
    success: `${o.code} cancelled`,
  });
  const [confirmCancel, setConfirmCancel] = useState(false);

  return (
    <div className="space-y-5 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={o.status} />
        <PriorityBadge priority={o.priority} />
        {o.timestamps.escalated && <span className="text-xs text-high">auto-escalated {timeAgo(o.timestamps.escalated)}</span>}
        <span className="ml-auto text-xs text-faint">created {timeAgo(o.timestamps.created)}</span>
      </div>

      <OrderMap order={o} className="h-[200px] overflow-hidden rounded-[12px] border border-line" />

      <RouteSummary pickup={o.pickup.address} drop={o.drop.address} />

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-[12px] border border-line bg-surface-2 p-4 text-[13px]">
        <Info k="Customer" v={o.customer?.name ?? "Unknown"} />
        <Info k="Recipient" v={`${o.recipient.name}`} sub={o.recipient.phone} />
        <Info k="Package" v={`${{ S: "Small", M: "Medium", L: "Large" }[o.packageSize]} · ${o.weightKg} kg`} />
        <Info k="Trip" v={formatKm(o.distanceKm)} />
        <Info k="Fare" v={pkr(o.fare)} sub={o.surge > 1 ? `${o.surge.toFixed(2)}x surge` : undefined} />
        <Info k="Delivery code" v={o.otp ? <span className="font-mono tracking-[0.2em]">{o.otp}</span> : "Hidden"} />
        {o.notes && <Info k="Notes" v={`"${o.notes}"`} className="col-span-2" />}
        {o.cancelReason && <Info k="Cancel reason" v={o.cancelReason} className="col-span-2" />}
      </dl>

      {!closed && (
        <section>
          <h3 className="text-[13px] font-semibold text-ink">Priority</h3>
          <p className="mt-0.5 text-xs text-muted">Raising priority moves it up every nearby rider&apos;s board immediately.</p>
          <Segmented
            className="mt-2.5 w-full [&>button]:flex-1"
            value={o.priority}
            onChange={(p) => p !== o.priority && setPriority.mutate(p)}
            options={(["NORMAL", "HIGH", "URGENT"] as Priority[]).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
          />
        </section>
      )}

      {o.status === "PENDING" && <AssignRider order={o} />}

      {o.rider && (
        <section className="flex items-center gap-3 rounded-[12px] border border-line p-3">
          <Avatar name={o.rider.name} size={36} />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium text-ink">{o.rider.name}</p>
            <p className="text-xs text-muted">
              {o.rider.vehicle} {o.rider.plate && `· ${o.rider.plate}`} · <Star size={10} weight="fill" className="inline text-high" /> {o.rider.rating.toFixed(1)}
            </p>
          </div>
        </section>
      )}

      <section>
        <h3 className="mb-3 text-[13px] font-semibold text-ink">Timeline</h3>
        <OrderTimeline status={o.status} timestamps={o.timestamps} events={o.timeline} riderName={o.rider?.name} />
      </section>

      {!closed && (
        <section className="border-t border-line pt-4">
          {confirmCancel ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="flex-1 text-[13px] text-ink">Cancel {o.code}? The customer and rider are notified.</p>
              <Button size="sm" variant="ghost" onClick={() => setConfirmCancel(false)}>
                Keep it
              </Button>
              <Button size="sm" variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate(undefined)}>
                Yes, cancel
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" className="text-urgent" onClick={() => setConfirmCancel(true)}>
              <Prohibit size={14} /> Cancel order
            </Button>
          )}
        </section>
      )}
    </div>
  );
}

function Info({ k, v, sub, className }: { k: string; v: React.ReactNode; sub?: string | null; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[11.5px] text-muted">{k}</dt>
      <dd className="mt-0.5 truncate text-ink">{v}</dd>
      {sub && <dd className="truncate text-[11.5px] text-faint">{sub}</dd>}
    </div>
  );
}

/** Manual dispatch: closest free riders first, with their current load. */
function AssignRider({ order }: { order: OrderDetail }) {
  const { data: riders, isLoading } = useRiders();
  const [picked, setPicked] = useState<string | null>(null);
  const assign = useAction((riderId: string) => api(`/api/orders/${order.id}/assign`, { method: "POST", json: { riderId } }), {
    success: () => `${order.code} assigned`,
  });

  const ranked = useMemo(
    () =>
      (riders ?? [])
        .filter((r) => r.isOnline && r.status === "active" && r.lat != null && r.lng != null)
        .map((r) => ({ ...r, km: haversineKm({ lat: r.lat!, lng: r.lng! }, order.pickup) }))
        .sort((a, b) => a.activeJobs - b.activeJobs || a.km - b.km)
        .slice(0, 6),
    [riders, order.pickup],
  );

  return (
    <section>
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        <UserCirclePlus size={15} /> Assign a rider
      </h3>
      <p className="mt-0.5 text-xs text-muted">Free riders closest to the pickup come first.</p>
      <div className="mt-2.5 divide-y divide-line overflow-hidden rounded-[12px] border border-line">
        {isLoading ? (
          <div className="space-y-2 p-3">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        ) : ranked.length === 0 ? (
          <p className="p-4 text-[13px] text-muted">No riders are online right now.</p>
        ) : (
          ranked.map((r) => {
            const full = r.activeJobs >= MAX_ACTIVE_JOBS_PER_RIDER;
            return (
              <div key={r.id} className="flex items-center gap-3 px-3 py-2.5">
                <Avatar name={r.name} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-ink">{r.name}</p>
                  <p className="text-[11.5px] text-muted tnum">
                    {formatKm(r.km)} away · {r.activeJobs ? `${r.activeJobs} active` : "free"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={picked === r.id ? "primary" : "secondary"}
                  disabled={full || assign.isPending}
                  loading={assign.isPending && picked === r.id}
                  onClick={() => (setPicked(r.id), assign.mutate(r.id))}
                >
                  {full ? "Full" : "Assign"}
                </Button>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

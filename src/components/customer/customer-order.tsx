"use client";

import { ArrowLeft, ChatCircleDots, Check, Copy, LinkSimple, Phone, ShareNetwork, ShieldCheck, Star, WifiSlash, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PriorityBadge, StatusBadge } from "@/components/app/order-bits";
import { ChatPanel } from "@/components/orders/chat-panel";
import { OrderMap, useOrderLegs } from "@/components/orders/order-map";
import { OrderTimeline } from "@/components/orders/order-timeline";
import { RouteSummary } from "@/components/orders/route-summary";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty";
import { Field, Input } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { RateRiderCard } from "./rate-rider";
import { cn } from "@/lib/cn";
import { api } from "@/lib/client/api";
import { copyText } from "@/lib/client/clipboard";
import { useAction, useNow, useOrder, useUnread } from "@/lib/client/hooks";
import type { OrderDetail } from "@/lib/client/types";
import { ACTIVE_STATUSES, OPEN_STATUSES, parseOrderCode, trackingPath } from "@/lib/domain";
import { dayClock, minutesBetween, pkr, timeAgo } from "@/lib/format";
import { formatKm } from "@/lib/geo";

export function CustomerOrder() {
  const { id } = useParams<{ id: string }>();
  const orderId = parseOrderCode(id ?? "");
  const { data: order, isLoading, error } = useOrder(orderId ?? 0, { poll: 5000 });

  if (error || !orderId)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="panel">
          <EmptyState icon={<X size={22} />} title="Order not found" body="It may belong to another account." action={<Link href="/customer"><Button>Back to deliveries</Button></Link>} />
        </div>
      </div>
    );
  if (isLoading || !order) return <OrderSkeleton />;
  return <OrderView order={order} />;
}

function OrderView({ order: o }: { order: OrderDetail }) {
  const [tab, setTab] = useState<"status" | "chat">("status");
  const { data: unread } = useUnread();
  const unreadCount = unread?.[o.id] ?? 0;
  const legs = useOrderLegs(o);
  const open = OPEN_STATUSES.includes(o.status);
  const eta = legs.enRoute ? legs.delivery?.durationMin : legs.beforePickup ? legs.approach?.durationMin : null;

  const headline =
    o.status === "PENDING"
      ? "Finding a nearby rider"
      : o.status === "ACCEPTED"
        ? eta != null ? `Rider arrives at pickup in ~${eta} min` : "Rider heading to pickup"
        : o.status === "PICKED_UP" || o.status === "IN_TRANSIT"
          ? eta != null ? `Arriving in ~${eta} min` : "On the way to drop-off"
          : o.status === "DELIVERED"
            ? `Delivered in ${minutesBetween(o.timestamps.created, o.timestamps.delivered)} min`
            : "Cancelled";

  const shareLink = () => shareTracking(o.code, o.trackingKey);

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/customer" className="-ml-2 grid h-9 w-9 place-items-center rounded-[10px] text-muted hover:bg-surface-3 hover:text-ink" aria-label="Back">
          <ArrowLeft size={18} />
        </Link>
        <h1 className="font-mono text-lg font-medium tracking-tight text-ink">{o.code}</h1>
        <PriorityBadge priority={o.priority} />
        <StatusBadge status={o.status} />
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" onClick={shareLink} disabled={!o.trackingKey}>
            <LinkSimple size={15} /> Share tracking
          </Button>
          {(o.status === "PENDING" || o.status === "ACCEPTED") && <CancelButton orderId={o.id} />}
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="panel overflow-hidden">
            <OrderMap order={o} className="h-[300px] sm:h-[380px]" />
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
              <div>
                <p className="text-[17px] font-semibold tracking-tight text-ink">{headline}</p>
                <p className="mt-0.5 text-[13px] text-muted">
                  Requested {timeAgo(o.timestamps.created)} · {formatKm(o.distanceKm)} trip · {pkr(o.fare)}
                </p>
              </div>
              {o.status === "PENDING" && <WaitingPulse />}
            </div>
          </div>

          {/* Mobile tabs */}
          <Segmented
            className="w-full lg:hidden"
            value={tab}
            onChange={setTab}
            options={[
              { value: "status", label: "Status" },
              { value: "chat", label: <>Chat {unreadCount > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] font-semibold text-accent-ink">{unreadCount}</span>}</> },
            ]}
          />

          <div className={cn("grid gap-5 md:grid-cols-2", tab !== "status" && "hidden lg:grid")}>
            <section className="panel p-5">
              <h2 className="mb-4 text-[15px] font-semibold text-ink">Progress</h2>
              <OrderTimeline status={o.status} timestamps={o.timestamps} events={o.timeline} riderName={o.rider?.name} />
            </section>
            <section className="panel p-5">
              <h2 className="mb-4 text-[15px] font-semibold text-ink">Details</h2>
              <RouteSummary pickup={o.pickup.address} drop={o.drop.address} />
              <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 text-[13px]">
                <Detail k="Recipient" v={o.recipient.name} />
                <Detail k="Phone" v={o.recipient.phone ?? "–"} mono />
                <Detail k="Package" v={`${{ S: "Small", M: "Medium", L: "Large" }[o.packageSize]} · ${o.weightKg} kg`} />
                <Detail k="Fare" v={`${pkr(o.fare)}${o.surge > 1 ? ` (×${o.surge})` : ""}`} mono />
                {o.notes && <Detail k="Note" v={o.notes} wide />}
                {o.cancelReason && <Detail k="Cancellation" v={o.cancelReason} wide />}
              </dl>
            </section>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          {o.rider ? <RiderCard order={o} /> : o.status === "PENDING" && <PendingCard createdAt={o.timestamps.created} />}
          {o.status === "DELIVERED" && o.rider && <RateRiderCard order={o} />}
          <ShareTrackingCard order={o} />
          {open && o.otp && (
            <section className="panel flex items-center gap-4 p-5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent-text">
                <ShieldCheck size={20} weight="fill" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] text-muted">Delivery code</p>
                <p className="text-xs text-faint">Share only with {o.recipient.name.split(" ")[0]}. The rider needs it to finish.</p>
              </div>
              <button
                onClick={() => copyText(o.otp!).then((ok) => (ok ? toast.success("Code copied") : toast.error("Couldn't copy. Read the code out instead.")))}
                className="group inline-flex items-center gap-1.5 rounded-[10px] border border-line px-3 py-2 font-mono text-xl font-semibold tracking-[0.2em] text-ink hover:border-line-strong"
                aria-label="Copy delivery code"
              >
                {o.otp}
                <Copy size={14} className="text-faint group-hover:text-ink" />
              </button>
            </section>
          )}
          <section className={cn("panel h-[480px] overflow-hidden lg:h-[520px]", tab !== "chat" && "hidden lg:block")}>
            <ChatPanel
              orderId={o.id}
              counterpart={o.rider?.name}
              className="h-full"
              closedReason={o.status === "DELIVERED" ? "Delivered. This conversation is now closed." : o.status === "CANCELLED" ? "This order was cancelled." : undefined}
            />
          </section>
          {tab === "status" && o.rider && open && (
            <Button className="lg:hidden" onClick={() => setTab("chat")}>
              <ChatCircleDots size={16} /> Message {o.rider.name.split(" ")[0]}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function RiderCard({ order: o }: { order: OrderDetail }) {
  const r = o.rider!;
  return (
    <section className="panel p-5">
      <p className="text-xs text-muted">Your rider</p>
      <div className="mt-3 flex items-center gap-3.5">
        <Avatar name={r.name} size={48} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-ink">{r.name}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
            <Star size={13} weight="fill" className="text-high" />
            {r.rating.toFixed(1)}
            {r.ratingCount > 0 && <span className="text-faint">({r.ratingCount})</span>} · {r.completedCount} deliveries
          </p>
        </div>
        {r.phone && (
          <a href={`tel:${r.phone.replace(/\s/g, "")}`} aria-label={`Call ${r.name}`} className="grid h-10 w-10 place-items-center rounded-full border border-line text-ink hover:bg-surface-3">
            <Phone size={17} />
          </a>
        )}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-[13px]">
        <div className="rounded-[10px] bg-surface-2 px-3 py-2">
          <p className="text-xs text-muted">Vehicle</p>
          <p className="mt-0.5 font-medium text-ink capitalize">{r.vehicle}</p>
        </div>
        <div className="rounded-[10px] bg-surface-2 px-3 py-2">
          <p className="text-xs text-muted">Plate</p>
          <p className="mt-0.5 font-mono font-medium text-ink">{r.plate ?? "–"}</p>
        </div>
      </div>
      <LiveLocationNote order={o} />
    </section>
  );
}

/**
 * Live tracking is only honest if it says how fresh it is. A position that stopped updating
 * (rider in a basement, phone asleep) is shown as the last known one, not as "live".
 */
function LiveLocationNote({ order: o }: { order: OrderDetail }) {
  const now = useNow();
  const at = o.rider?.location?.at ?? null;
  const active = ACTIVE_STATUSES.includes(o.status);
  if (!active) {
    return <p className="mt-3 text-[11.5px] text-faint">Live location sharing ends when the delivery is completed or cancelled.</p>;
  }
  if (!at) {
    return (
      <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted">
        <WifiSlash size={12} /> Waiting for your rider&apos;s first location update.
      </p>
    );
  }
  // `now` is 0 until the clock mounts; treat that first paint as fresh rather than stale.
  const stale = now > 0 && now - new Date(at).getTime() > 90_000;
  return (
    <p className={cn("mt-3 flex items-center gap-1.5 text-[11.5px]", stale ? "text-high" : "text-ok")}>
      <span className="relative flex h-1.5 w-1.5">
        {!stale && <span className="absolute inset-0 animate-ping rounded-full bg-ok" />}
        <span className={cn("relative h-1.5 w-1.5 rounded-full", stale ? "bg-high" : "bg-ok")} />
      </span>
      {stale ? `Last known position, ${timeAgo(at)}` : `Live · updated ${timeAgo(at)}`}
    </p>
  );
}

function PendingCard({ createdAt }: { createdAt: string }) {
  return (
    <section className="panel p-5">
      <div className="flex items-center gap-3">
        <WaitingPulse />
        <div>
          <p className="text-[15px] font-semibold text-ink">Looking for a rider</p>
          <p className="text-[13px] text-muted">Waiting since {dayClock(createdAt)}</p>
        </div>
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-muted">
        Your request is at the top of every nearby rider&apos;s list, ranked by distance and priority. If it waits too long, its priority rises automatically.
      </p>
    </section>
  );
}

function WaitingPulse() {
  return (
    <span className="relative grid h-10 w-10 place-items-center">
      <span className="absolute inset-0 animate-[pulse-ring_2.2s_cubic-bezier(0.2,0.7,0.2,1)_infinite] rounded-full bg-accent" />
      <span className="absolute inset-0 animate-[pulse-ring_2.2s_cubic-bezier(0.2,0.7,0.2,1)_1.1s_infinite] rounded-full bg-accent" />
      <span className="relative h-3.5 w-3.5 rounded-full border-2 border-surface bg-accent-ink" />
    </span>
  );
}

function CancelButton({ orderId }: { orderId: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const cancel = useAction(() => api(`/api/orders/${orderId}/cancel`, { method: "POST", json: { reason: reason || undefined } }), {
    success: "Order cancelled",
    onSuccess: () => setOpen(false),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">
          Cancel
        </Button>
      </DialogTrigger>
      <DialogContent title="Cancel this delivery?" description="Free before pickup. Your rider will be notified right away.">
        <div className="space-y-4 p-5">
          <Field label="Reason" htmlFor="reason" hint="Optional">
            <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Changed my plans" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate(undefined)}>
              Cancel delivery
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One link, usable by anyone the customer forwards it to, that shows live progress without
 * a login. The key in it is an HMAC of the order id, so sequential order codes can't be
 * walked to read someone else's delivery.
 */
async function shareTracking(code: string, key: string | null) {
  if (!key) return;
  const url = `${window.location.origin}${trackingPath(code, key)}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: `Track ${code}`, text: `Follow this LogiPulse delivery live`, url });
      return;
    } catch (e) {
      // "AbortError" is the user dismissing the share sheet; anything else falls back to copying.
      if ((e as Error).name === "AbortError") return;
    }
  }
  if (await copyText(url)) toast.success("Tracking link copied", { description: url });
  else toast("Copy this tracking link", { description: url, duration: 15_000 });
}

function ShareTrackingCard({ order: o }: { order: OrderDetail }) {
  const [copied, setCopied] = useState(false);
  if (!o.trackingKey) return null;
  const path = trackingPath(o.code, o.trackingKey);
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;

  const copy = async () => {
    if (await copyText(url)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast("Copy this tracking link", { description: url, duration: 15_000 });
    }
  };

  return (
    <section className="panel p-5">
      <p className="text-[15px] font-semibold text-ink">Share tracking</p>
      <p className="mt-1 text-[13px] text-muted">
        {o.status === "DELIVERED" || o.status === "CANCELLED"
          ? "The link still works and shows how this delivery went."
          : `Send ${o.recipient.name.split(" ")[0]} a live map. No app, no login, and it never shows your delivery code.`}
      </p>
      <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-line bg-surface-2 px-3 py-2">
        <LinkSimple size={15} className="shrink-0 text-faint" />
        <input
          readOnly
          value={url}
          aria-label="Public tracking link"
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 bg-transparent font-mono text-[11.5px] text-ink-2 outline-none"
        />
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="secondary" className="flex-1" onClick={copy}>
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy link"}
        </Button>
        <Button size="sm" variant="primary" className="flex-1" onClick={() => void shareTracking(o.code, o.trackingKey)}>
          <ShareNetwork size={14} /> Share
        </Button>
        <a
          href={path}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-8 items-center rounded-[9px] border border-line px-3 text-[13px] font-medium text-ink-2 hover:border-line-strong hover:text-ink"
        >
          Preview
        </a>
      </div>
    </section>
  );
}

function Detail({ k, v, mono, wide }: { k: string; v: string; mono?: boolean; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <dt className="text-xs text-muted">{k}</dt>
      <dd className={cn("mt-0.5 text-ink", mono && "font-mono tnum")}>{v}</dd>
    </div>
  );
}

function OrderSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
      <Skeleton className="h-7 w-64" />
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Skeleton className="h-[440px] rounded-[14px]" />
        <div className="space-y-5">
          <Skeleton className="h-40 rounded-[14px]" />
          <Skeleton className="h-72 rounded-[14px]" />
        </div>
      </div>
    </div>
  );
}

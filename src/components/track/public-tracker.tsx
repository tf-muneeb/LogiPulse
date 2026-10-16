"use client";

import { CheckCircle, MapPin, Motorcycle, Package, Star, XCircle } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { use } from "react";
import { Logo } from "@/components/app/logo";
import { ThemeSwitcher } from "@/components/app/theme-switcher";
import { StatusProgress } from "@/components/app/order-bits";
import { OrderMap, useOrderLegs } from "@/components/orders/order-map";
import { RouteSummary } from "@/components/orders/route-summary";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { api } from "@/lib/client/api";
import type { OrderStatus, Priority } from "@/lib/domain";
import { clock } from "@/lib/format";

type Tracked = {
  code: string;
  status: OrderStatus;
  priority: Priority;
  pickup: { address: string; lat: number; lng: number };
  drop: { address: string; lat: number; lng: number };
  recipientFirstName: string;
  distanceKm: number;
  rider: { name: string | null; vehicle: string | null; rating: number | null; location: { lat: number; lng: number; at: string | null } | null } | null;
  timestamps: Record<"created" | "accepted" | "pickedUp" | "inTransit" | "delivered" | "cancelled", string | null>;
};

const HEADLINE: Record<OrderStatus, (name: string) => string> = {
  PENDING: () => "Finding a rider nearby",
  ACCEPTED: (r) => `${r} is heading to pickup`,
  PICKED_UP: (r) => `${r} has the parcel`,
  IN_TRANSIT: (r) => `${r} is on the way to you`,
  DELIVERED: () => "Delivered",
  CANCELLED: () => "This delivery was cancelled",
};

/** Public, no-login tracking link the customer can share with the recipient. */
export function PublicTracker({ code: codePromise }: { code: Promise<string> }) {
  const code = use(codePromise);
  const key = useSearchParams().get("k") ?? "";
  const { data, isLoading, error } = useQuery({
    queryKey: ["track", code, key],
    queryFn: () => api<Tracked>(`/api/track/${encodeURIComponent(code)}?${new URLSearchParams({ k: key })}`),
    refetchInterval: (q) => (q.state.data && ["DELIVERED", "CANCELLED"].includes(q.state.data.status) ? false : 8000),
  });

  return (
    <div className="min-h-[100dvh] bg-bg">
      <header className="flex h-14 items-center justify-between border-b border-line bg-surface px-4 sm:px-6">
        <Link href="/">
          <Logo />
        </Link>
        <span className="flex items-center gap-3">
          <span className="font-mono text-[12.5px] text-muted">{code.toUpperCase()}</span>
          <ThemeSwitcher />
        </span>
      </header>
      {error ? (
        <div className="mx-auto max-w-md px-6 py-24 text-center">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-surface-3 text-muted">
            <Package size={22} />
          </span>
          <h1 className="mt-4 text-lg font-semibold text-ink">We couldn&apos;t find that delivery</h1>
          <p className="mt-1 text-sm text-muted">Open the full tracking link the sender shared with you. Links look like /track/LP-1042?k=…</p>
        </div>
      ) : isLoading || !data ? (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_420px]">
          <Skeleton className="h-[48dvh] rounded-none lg:h-[calc(100dvh-56px)]" />
          <div className="space-y-4 p-6">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-1.5 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      ) : (
        <Loaded t={data} />
      )}
    </div>
  );
}

function Loaded({ t }: { t: Tracked }) {
  const riderName = t.rider?.name ?? "Your rider";
  const order = { status: t.status, pickup: t.pickup, drop: t.drop, rider: t.rider ? { name: riderName, location: t.rider.location } : null };
  const legs = useOrderLegs(order);
  const eta = legs.enRoute ? legs.delivery?.durationMin : legs.beforePickup ? (legs.approach?.durationMin ?? 0) + (legs.trip?.durationMin ?? 0) : null;
  const done = t.status === "DELIVERED";
  const cancelled = t.status === "CANCELLED";

  const steps: { label: string; at: string | null }[] = [
    { label: "Booked", at: t.timestamps.created },
    { label: "Rider assigned", at: t.timestamps.accepted },
    { label: "Picked up", at: t.timestamps.pickedUp },
    { label: "On the way", at: t.timestamps.inTransit },
    { label: "Delivered", at: t.timestamps.delivered },
  ];

  return (
    <div className="grid lg:h-[calc(100dvh-56px)] lg:grid-cols-[minmax(0,1fr)_420px]">
      <OrderMap order={order} className="h-[46dvh] lg:h-full" />
      <aside className="scroll-thin relative -mt-4 rounded-t-[18px] border-t border-line bg-surface px-5 pt-6 pb-10 lg:mt-0 lg:overflow-y-auto lg:rounded-none lg:border-t-0 lg:border-l sm:px-7">
        <p className="text-[13px] text-muted">For {t.recipientFirstName}</p>
        <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
          {done && <CheckCircle size={24} weight="fill" className="text-ok" />}
          {cancelled && <XCircle size={24} className="text-muted" />}
          {HEADLINE[t.status](riderName)}
        </h1>
        {eta != null && eta > 0 && !done && (
          <p className="mt-2 text-sm text-ink-2">
            Arriving in about <span className="font-mono font-medium text-ink">{Math.max(1, Math.round(eta))} min</span>
          </p>
        )}
        {done && <p className="mt-2 text-sm text-muted">Handed over at {clock(t.timestamps.delivered)}.</p>}
        <StatusProgress status={t.status} className="mt-5" />

        {t.rider && !cancelled && (
          <div className="mt-6 flex items-center gap-3 rounded-[12px] border border-line p-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-ink text-accent-on-ink">
              <Motorcycle size={20} />
            </span>
            <div>
              <p className="text-[14px] font-medium text-ink">{riderName}</p>
              <p className="flex items-center gap-1 text-xs text-muted capitalize">
                {t.rider.vehicle ?? "bike"}
                {t.rider.rating != null && (
                  <>
                    {" "}
                    · <Star size={11} weight="fill" className="text-high" /> {t.rider.rating.toFixed(1)}
                  </>
                )}
              </p>
            </div>
          </div>
        )}

        <div className="mt-6">
          <RouteSummary pickup={t.pickup.address} drop={t.drop.address} />
        </div>

        <ol className="mt-7 space-y-0">
          {steps.map((s, i) => {
            const reached = !!s.at;
            const next = !reached && (i === 0 || !!steps[i - 1].at) && !cancelled;
            return (
              <li key={s.label} className="relative flex gap-3 pb-4 last:pb-0">
                {i < steps.length - 1 && <span className={cn("absolute top-4 left-[5px] h-full w-px", reached && steps[i + 1].at ? "bg-ink" : "bg-line-strong")} />}
                <span className={cn("relative mt-1 h-[11px] w-[11px] shrink-0 rounded-full border-2", reached ? "border-ink bg-ink" : next ? "border-ink bg-surface" : "border-line-strong bg-surface")} />
                <span className={cn("flex-1 text-[13.5px]", reached ? "text-ink" : "text-faint")}>{s.label}</span>
                <span className="font-mono text-[12px] text-muted tnum">{s.at ? clock(s.at) : ""}</span>
              </li>
            );
          })}
        </ol>

        <p className="mt-8 flex items-center gap-1.5 text-[11.5px] text-faint">
          <MapPin size={12} /> Live location refreshes automatically.
        </p>
      </aside>
    </div>
  );
}

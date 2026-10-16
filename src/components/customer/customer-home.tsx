"use client";

import { ArrowRight, ChatCircleDots, MagnifyingGlass, Package, Plus, Star } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo } from "react";
import { PriorityBadge, StatusBadge, StatusProgress } from "@/components/app/order-bits";
import { PageHeader } from "@/components/app/shell";
import { RouteSummary } from "@/components/orders/route-summary";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { useMe, useMyOrders, useUnread } from "@/lib/client/hooks";
import { RateRiderButton, isRatable } from "./rate-rider";
import type { Order } from "@/lib/client/types";
import { OPEN_STATUSES } from "@/lib/domain";
import { dayClock, pkr, timeAgo } from "@/lib/format";
import { formatKm } from "@/lib/geo";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function CustomerHome() {
  const { data: me } = useMe();
  const { data: orders, isLoading, error, refetch } = useMyOrders();
  const { data: unread } = useUnread();

  const { active, history, stats, unrated } = useMemo(() => {
    const list = orders ?? [];
    const active = list.filter((o) => OPEN_STATUSES.includes(o.status));
    const history = list.filter((o) => !OPEN_STATUSES.includes(o.status));
    const delivered = history.filter((o) => o.status === "DELIVERED");
    return {
      active,
      history,
      stats: { delivered: delivered.length, spent: delivered.reduce((s, o) => s + o.fare, 0), km: delivered.reduce((s, o) => s + o.distanceKm, 0) },
      unrated: delivered.filter((o) => o.canRate).length,
    };
  }, [orders]);

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <PageHeader
        title={me ? `${greeting()}, ${me.name.split(" ")[0]}` : <Skeleton inline className="h-7 w-56" />}
        description="Your deliveries update here the moment a rider moves them."
        actions={
          <Link href="/customer/new">
            <Button variant="accent" size="lg">
              <Plus size={17} weight="bold" /> Send a parcel
            </Button>
          </Link>
        }
      />

      {error ? (
        <div className="panel mt-8">
          <EmptyState icon={<Package size={22} />} title="Couldn't load your deliveries" body={(error as Error).message} action={<Button onClick={() => refetch()}>Try again</Button>} />
        </div>
      ) : isLoading ? (
        <div className="mt-8 grid gap-3 md:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="panel space-y-4 p-5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-1.5 w-full" />
            </div>
          ))}
        </div>
      ) : orders && orders.length === 0 ? (
        <div className="panel mt-8">
          <EmptyState
            icon={<Package size={22} />}
            title="No deliveries yet"
            body="Book your first pickup. A nearby rider usually accepts within a few minutes."
            action={
              <Link href="/customer/new">
                <Button variant="primary">Send a parcel</Button>
              </Link>
            }
          />
        </div>
      ) : (
        <>
          <dl className="mt-7 grid grid-cols-3 gap-px overflow-hidden rounded-[14px] border border-line bg-line">
            {[
              { k: "In progress", v: String(active.length) },
              { k: "Delivered", v: String(stats.delivered) },
              { k: "Spent on delivery", v: pkr(stats.spent) },
            ].map((s) => (
              <div key={s.k} className="bg-surface px-4 py-3.5 sm:px-5">
                <dt className="text-xs text-muted">{s.k}</dt>
                <dd className="mt-1 font-mono text-lg font-medium tracking-tight text-ink tnum sm:text-xl">{s.v}</dd>
              </div>
            ))}
          </dl>

          <section className="mt-9">
            <h2 className="text-[15px] font-semibold text-ink">In progress</h2>
            {active.length === 0 ? (
              <p className="mt-3 rounded-[14px] border border-dashed border-line-strong px-5 py-6 text-sm text-muted">
                Nothing on the road right now.
              </p>
            ) : (
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <AnimatePresence initial={false}>
                  {active.map((o) => (
                    <ActiveCard key={o.id} order={o} unread={unread?.[o.id] ?? 0} />
                  ))}
                </AnimatePresence>
              </div>
            )}
          </section>

          {history.length > 0 && (
            <section className="mt-10">
              <h2 className="text-[15px] font-semibold text-ink">History</h2>
              <div className="panel mt-3 divide-y divide-line overflow-hidden">
                {history.map((o) => (
                  <HistoryRow key={o.id} order={o} />
                ))}
              </div>
              {unrated > 0 && (
                <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-muted">
                  <Star size={13} weight="fill" className="text-high" />
                  {unrated} {unrated === 1 ? "delivery is" : "deliveries are"} waiting for your rating. It&apos;s what keeps good riders on urgent jobs.
                </p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

/**
 * A past delivery. The row stays a link to the order, with the rating control beside it
 * rather than inside it, so rating never means navigating away first.
 */
function HistoryRow({ order: o }: { order: Order }) {
  return (
    <div className="flex items-center gap-2 px-4 transition-colors hover:bg-surface-2 sm:px-5">
      <Link href={`/customer/orders/${o.id}`} className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3.5 sm:grid-cols-[110px_minmax(0,1fr)_120px_100px_110px]">
        <span className="hidden font-mono text-[12.5px] text-muted sm:block">{o.code}</span>
        <span className="min-w-0">
          <span className="block truncate text-[13.5px] text-ink">
            {o.pickup.address.split(",")[0]} <span className="text-faint">to</span> {o.drop.address.split(",")[0]}
          </span>
          <span className="block text-xs text-muted sm:hidden">
            {o.code} · {dayClock(o.timestamps.created)}
          </span>
        </span>
        <span className="hidden text-[13px] text-muted sm:block">{dayClock(o.timestamps.created)}</span>
        <span className="hidden text-right font-mono text-[13px] text-ink tnum sm:block">{pkr(o.fare)}</span>
        <span className="flex justify-end">
          <StatusBadge status={o.status} />
        </span>
      </Link>
      {isRatable(o) && <RateRiderButton order={o} className="shrink-0" />}
    </div>
  );
}

function ActiveCard({ order: o, unread }: { order: Order; unread: number }) {
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 30 }}>
      <Link
        href={`/customer/orders/${o.id}`}
        className={cn(
          "panel group flex h-full flex-col gap-4 p-5 transition-all hover:-translate-y-px hover:border-line-strong hover:shadow-md",
          o.priority === "URGENT" && "shadow-[inset_3px_0_0_var(--urgent)]",
          o.priority === "HIGH" && "shadow-[inset_3px_0_0_var(--high)]",
        )}
      >
        <div className="flex items-center gap-2">
          <span className="font-mono text-[12.5px] text-muted">{o.code}</span>
          <PriorityBadge priority={o.priority} quiet />
          <span className="ml-auto">
            <StatusBadge status={o.status} />
          </span>
        </div>
        <RouteSummary pickup={o.pickup.address} drop={o.drop.address} compact />
        <StatusProgress status={o.status} />
        <div className="flex items-center gap-3 border-t border-line pt-4">
          {o.rider ? (
            <>
              <Avatar name={o.rider.name} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium text-ink">{o.rider.name}</span>
                <span className="block text-xs text-muted capitalize">
                  {o.rider.vehicle} · {o.rider.plate}
                </span>
              </span>
              {unread > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-ink">
                  <ChatCircleDots size={13} weight="fill" /> {unread}
                </span>
              )}
            </>
          ) : (
            <>
              <span className="relative grid h-8 w-8 place-items-center rounded-full bg-surface-3 text-muted">
                <span className="absolute inset-0 animate-ping rounded-full bg-accent/40" />
                <MagnifyingGlass size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-medium text-ink">Finding a nearby rider</span>
                <span className="block text-xs text-muted">Requested {timeAgo(o.timestamps.created)}</span>
              </span>
            </>
          )}
          <span className="text-right">
            <span className="block font-mono text-[13.5px] text-ink tnum">{pkr(o.fare)}</span>
            <span className="block text-xs text-muted">{formatKm(o.distanceKm)}</span>
          </span>
          <ArrowRight size={15} className="text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
        </div>
      </Link>
    </motion.div>
  );
}

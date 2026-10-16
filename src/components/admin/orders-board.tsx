"use client";

import { CaretLeft, CaretRight, MagnifyingGlass, Package, X } from "@phosphor-icons/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PriorityBadge, priorityRowClass, StatusBadge, StatusProgress } from "@/components/app/order-bits";
import { PageHeader } from "@/components/app/shell";
import { RouteSummary } from "@/components/orders/route-summary";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { useAdminOrders, useOverview } from "@/lib/client/hooks";
import type { Order } from "@/lib/client/types";
import { OPEN_STATUSES, PICKUP_SLA_MIN, PRIORITY_LABEL, STATUS_LABEL, slaState, type OrderStatus, type Priority } from "@/lib/domain";
import { pkr, timeAgo, waitLabel } from "@/lib/format";
import { OrderDrawer } from "./order-drawer";

const STATUS_TABS = ["OPEN", "PENDING", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "CANCELLED", "ALL"] as const;
const PRIO_TABS = ["ALL", "URGENT", "HIGH", "NORMAL"] as const;

export function OrdersBoard() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const status = (params.get("status") ?? "ALL").toUpperCase();
  const priority = (params.get("priority") ?? "ALL").toUpperCase();
  const q = params.get("q") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const openId = Number(params.get("order")) || null;

  const setParams = (patch: Record<string, string | number | null>, resetPage = true) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "" || v === "ALL") next.delete(k);
      else next.set(k, String(v));
    }
    if (resetPage && !("page" in patch)) next.delete("page");
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const [search, setSearch] = useState(q);
  const [syncedQ, setSyncedQ] = useState(q);
  if (q !== syncedQ) {
    setSyncedQ(q);
    setSearch(q);
  }
  useEffect(() => {
    if (search === q) return;
    const t = setTimeout(() => setParams({ q: search.trim() || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const filter = { status, priority, q, page };
  const { data, isLoading, isFetching, error, refetch } = useAdminOrders(filter);
  const { data: overview } = useOverview();

  const counts = useMemo(() => {
    const sc = overview?.statusCounts ?? {};
    const open = OPEN_STATUSES.reduce((s, k) => s + (sc[k] ?? 0), 0);
    const all = Object.values(sc).reduce((s, n) => s + n, 0);
    return { ...sc, OPEN: open, ALL: all } as Record<string, number>;
  }, [overview]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader title="Orders" description="Urgent and high priority work is always pinned to the top of open orders." />

      <div className="mt-6 space-y-3">
        <div className="scroll-thin -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="flex w-max gap-1 border-b border-line">
            {STATUS_TABS.map((s) => {
              const active = status === s;
              return (
                <button
                  key={s}
                  onClick={() => setParams({ status: s })}
                  className={cn(
                    "relative flex h-10 items-center gap-1.5 px-3 text-[13px] whitespace-nowrap transition-colors",
                    active ? "font-medium text-ink" : "text-muted hover:text-ink",
                  )}
                >
                  {s === "ALL" ? "All" : s === "OPEN" ? "Open" : STATUS_LABEL[s as OrderStatus]}
                  {counts[s] != null && <span className="font-mono text-[11px] text-faint tnum">{counts[s]}</span>}
                  {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative flex-1 sm:max-w-[360px]">
            <MagnifyingGlass size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order code, address, customer or rider"
              className="h-10 w-full rounded-[10px] border border-line bg-surface pr-9 pl-9 text-sm text-ink shadow-sm outline-none placeholder:text-faint focus:shadow-[var(--ring)]"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute top-1/2 right-2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-surface-3" aria-label="Clear search">
                <X size={13} />
              </button>
            )}
          </label>
          <div className="flex gap-1.5 overflow-x-auto">
            {PRIO_TABS.map((p) => {
              const active = priority === p;
              const n = p === "ALL" ? null : overview?.priorityOpen[p as Priority];
              return (
                <button
                  key={p}
                  onClick={() => setParams({ priority: p })}
                  className={cn(
                    "flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] whitespace-nowrap transition-colors",
                    active
                      ? p === "URGENT"
                        ? "border-urgent bg-urgent text-on-urgent"
                        : p === "HIGH"
                          ? "border-high bg-high text-on-high"
                          : "border-ink bg-ink text-bg"
                      : "border-line bg-surface text-ink-2 hover:border-line-strong",
                  )}
                >
                  {p === "ALL" ? "Any priority" : PRIORITY_LABEL[p as Priority]}
                  {n != null && n > 0 && <span className={cn("font-mono text-[10.5px] tnum", active ? "opacity-80" : "text-faint")}>{n} open</span>}
                </button>
              );
            })}
          </div>
          <span className={cn("ml-auto hidden text-xs text-faint transition-opacity sm:block", isFetching ? "opacity-100" : "opacity-0")}>Refreshing</span>
        </div>
      </div>

      <div className="panel mt-4 overflow-hidden">
        {error ? (
          <EmptyState icon={<Package size={22} />} title="Couldn't load orders" body={(error as Error).message} action={<Button onClick={() => refetch()}>Try again</Button>} />
        ) : isLoading || !data ? (
          <div className="divide-y divide-line">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-4">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<MagnifyingGlass size={22} />}
            title="No orders match"
            body={q ? `Nothing found for "${q}" with these filters.` : "Try another status or priority."}
            action={
              <Button onClick={() => (setSearch(""), router.replace(pathname))} variant="secondary">
                Clear filters
              </Button>
            }
          />
        ) : (
          <>
            <table className="hidden w-full text-left text-[13px] md:table">
              <thead className="border-b border-line bg-surface-2 text-[11.5px] text-muted">
                <tr>
                  <th className="py-2.5 pr-3 pl-4 font-medium">Order</th>
                  <th className="px-3 font-medium">Priority</th>
                  <th className="px-3 font-medium">Status</th>
                  <th className="px-3 font-medium">Route</th>
                  <th className="hidden px-3 font-medium xl:table-cell">Customer</th>
                  <th className="px-3 font-medium">Rider</th>
                  <th className="py-2.5 pr-4 pl-3 text-right font-medium">Fare</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((o) => (
                  <Row key={o.id} o={o} onOpen={() => setParams({ order: o.id }, false)} active={openId === o.id} />
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-line md:hidden">
              {data.items.map((o) => (
                <MobileRow key={o.id} o={o} onOpen={() => setParams({ order: o.id }, false)} />
              ))}
            </ul>
          </>
        )}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
            <span className="tnum">
              {(page - 1) * data.pageSize + 1}–{Math.min(page * data.pageSize, data.total)} of {data.total}
            </span>
            <div className="flex items-center gap-1">
              <Button size="icon-sm" variant="ghost" disabled={page <= 1} onClick={() => setParams({ page: page - 1 }, false)} aria-label="Previous page">
                <CaretLeft size={14} />
              </Button>
              <span className="px-2 font-mono tnum">
                {page} / {pages}
              </span>
              <Button size="icon-sm" variant="ghost" disabled={page >= pages} onClick={() => setParams({ page: page + 1 }, false)} aria-label="Next page">
                <CaretRight size={14} />
              </Button>
            </div>
          </div>
        )}
      </div>

      <OrderDrawer orderId={openId} onClose={() => setParams({ order: null }, false)} />
    </div>
  );
}

function waiting(o: Order) {
  if (o.status !== "PENDING") return null;
  const min = (Date.now() - new Date(o.timestamps.created).getTime()) / 60000;
  return { min, state: slaState(o.priority, min) };
}

function WaitTag({ o }: { o: Order }) {
  const w = waiting(o);
  if (!w) return null;
  return (
    <span className={cn("text-[11.5px] tnum", w.state === "breached" ? "text-urgent" : w.state === "risk" ? "text-high" : "text-muted")}>
      {w.min < 1 ? "just now" : `waiting ${waitLabel(w.min)}`}
      {w.state !== "ok" && <span className="text-faint"> / {PICKUP_SLA_MIN[o.priority]}m</span>}
    </span>
  );
}

function Row({ o, onOpen, active }: { o: Order; onOpen: () => void; active: boolean }) {
  const closed = o.status === "DELIVERED" || o.status === "CANCELLED";
  return (
    <tr
      onClick={onOpen}
      className={cn("cursor-pointer transition-colors hover:bg-surface-2", !closed && priorityRowClass(o.priority), active && "bg-surface-3", closed && "text-muted")}
    >
      <td className="py-3 pr-3 pl-4 align-top">
        <p className="font-mono text-[12.5px] font-medium text-ink">{o.code}</p>
        <p className="mt-0.5 text-[11.5px] text-faint">{timeAgo(o.timestamps.created)}</p>
      </td>
      <td className="px-3 py-3 align-top">
        <div className="flex flex-col items-start gap-1">
          <PriorityBadge priority={o.priority} />
          {o.timestamps.escalated && <span className="text-[11px] text-high">auto-escalated</span>}
        </div>
      </td>
      <td className="px-3 py-3 align-top">
        <StatusBadge status={o.status} />
        <div className="mt-1.5 w-28">{o.status === "PENDING" ? <WaitTag o={o} /> : <StatusProgress status={o.status} />}</div>
      </td>
      <td className="max-w-[320px] px-3 py-3 align-top">
        <RouteSummary pickup={o.pickup.address} drop={o.drop.address} compact className="text-[13px]" />
      </td>
      <td className="hidden px-3 py-3 align-top xl:table-cell">
        <p className="text-ink">{o.customer?.name}</p>
        <p className="text-[11.5px] text-faint">to {o.recipient.name}</p>
      </td>
      <td className="px-3 py-3 align-top">
        {o.rider ? (
          <span className="flex items-center gap-2">
            <Avatar name={o.rider.name} size={24} />
            <span className="truncate text-ink">{o.rider.name}</span>
          </span>
        ) : o.status === "PENDING" ? (
          <span className="text-[12.5px] text-muted">Unassigned</span>
        ) : (
          <span className="text-faint">None</span>
        )}
      </td>
      <td className="py-3 pr-4 pl-3 text-right align-top">
        <p className="font-mono text-ink tnum">{pkr(o.fare)}</p>
        <p className="text-[11.5px] text-faint tnum">{o.distanceKm.toFixed(1)} km</p>
      </td>
    </tr>
  );
}

function MobileRow({ o, onOpen }: { o: Order; onOpen: () => void }) {
  const closed = o.status === "DELIVERED" || o.status === "CANCELLED";
  return (
    <li>
      <button onClick={onOpen} className={cn("block w-full px-4 py-3.5 text-left", !closed && priorityRowClass(o.priority))}>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[12.5px] font-medium text-ink">{o.code}</span>
          <PriorityBadge priority={o.priority} quiet />
          <StatusBadge status={o.status} className="ml-auto" />
        </div>
        <RouteSummary pickup={o.pickup.address} drop={o.drop.address} compact className="mt-2.5" />
        <div className="mt-2 flex items-center justify-between text-xs text-muted">
          <span>{o.rider ? o.rider.name : o.status === "PENDING" ? <WaitTag o={o} /> : "No rider"}</span>
          <span className="font-mono text-ink tnum">{pkr(o.fare)}</span>
        </div>
      </button>
    </li>
  );
}

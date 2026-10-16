"use client";

import { ArrowRight, Info, Lightning, ListBullets, MapTrifold, Sparkle, Table, Timer, WifiSlash } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PriorityBadge, StatusBadge, priorityRowClass } from "@/components/app/order-bits";
import { LiveMap, type MapMarker } from "@/components/map/live-map";
import { RouteSummary } from "@/components/orders/route-summary";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { ApiClientError, api } from "@/lib/client/api";
import { useAction, useMe, useMyOrders, useNearby } from "@/lib/client/hooks";
import type { NearbyOrder } from "@/lib/client/types";
import { ACTIVE_STATUSES, SCORE_WEIGHTS, slaState, type Priority, riderEarning } from "@/lib/domain";
import { pkr, waitLabel } from "@/lib/format";
import { formatKm } from "@/lib/geo";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UnreadMessages, VerificationGate } from "./rider-alerts";
import { LocationPicker, OnlineToggle } from "./rider-controls";
import { useRiderLocation } from "./rider-location";

type Sort = "smart" | "nearest" | "priority";
type PFilter = "ALL" | Priority;

export function RequestBoard() {
  const router = useRouter();
  const { data: me } = useMe();
  const { position } = useRiderLocation();
  const [sort, setSort] = useState<Sort>("smart");
  const [filter, setFilter] = useState<PFilter>("ALL");
  const [radius, setRadius] = useState(10);
  const [view, setView] = useState<"cards" | "table">("cards");
  const [mobileMap, setMobileMap] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [taken, setTaken] = useState<Record<number, string>>({});
  const online = !!me?.rider?.isOnline;

  const { data, isLoading, error, isFetching } = useNearby(position ? { lat: position.lat, lng: position.lng, radius, priority: "ALL", sort } : null);
  const { data: jobs } = useMyOrders();
  const active = (jobs ?? []).filter((j) => ACTIVE_STATUSES.includes(j.status));

  const counts = useMemo(() => {
    const c = { ALL: 0, URGENT: 0, HIGH: 0, NORMAL: 0 };
    for (const o of data ?? []) {
      c.ALL++;
      c[o.priority]++;
    }
    return c;
  }, [data]);
  const items = useMemo(() => (data ?? []).filter((o) => filter === "ALL" || o.priority === filter), [data, filter]);
  const best = sort === "smart" ? items[0] : undefined;

  const accept = useAction((id: number) => api(`/api/orders/${id}/accept`, { method: "POST" }), {
    silent: true,
    onSuccess: (_r, id) => {
      toast.success("Order accepted", { description: "Head to the pickup. The customer can see you now." });
      router.push(`/rider/jobs/${id}`);
    },
  });
  const onAccept = (o: NearbyOrder) =>
    accept.mutate(o.id, {
      onError: (e) => {
        if (e instanceof ApiClientError && e.status === 409) setTaken((t) => ({ ...t, [o.id]: e.message }));
        toast.error(e.message);
      },
    });

  const markers = useMemo<MapMarker[]>(() => {
    const m: MapMarker[] = items.map((o) => ({
      id: `o${o.id}`,
      kind: "order",
      lat: o.pickup.lat,
      lng: o.pickup.lng,
      priority: o.priority,
      label: formatKm(o.pickupDistanceKm),
      active: hover === o.id || o.id === best?.id,
      dim: hover != null && hover !== o.id,
      onClick: () => document.getElementById(`req-${o.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }),
    }));
    if (position) m.push({ id: "me", kind: "me", lat: position.lat, lng: position.lng, label: "You" });
    return m;
  }, [items, position, hover, best?.id]);

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-ink sm:text-2xl">Nearby requests</h1>
          <p className="mt-1 text-sm text-muted">
            Distances are calculated live from your position.{" "}
            {data && (
              <span className="text-ink-2">
                {counts.ALL} open within {radius} km{isFetching ? "" : ""}.
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LocationPicker className="max-w-[240px]" />
          <OnlineToggle />
        </div>
      </div>

      <VerificationGate className="mt-5" />
      <UnreadMessages className="mt-4" />

      {active.length > 0 && (
        <Link href={active.length === 1 ? `/rider/jobs/${active[0].id}` : "/rider/jobs"} className="mt-5 flex items-center gap-3 rounded-[14px] bg-ink px-4 py-3 text-bg transition-opacity hover:opacity-95">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inset-0 animate-ping rounded-full bg-accent-on-ink" />
            <span className="relative h-2.5 w-2.5 rounded-full bg-accent-on-ink" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[13.5px]">
            {active.length === 1 ? (
              <>
                Active job <span className="font-mono">{active[0].code}</span> · {active[0].status === "ACCEPTED" ? "head to pickup" : "deliver to " + active[0].drop.address.split(",")[0]}
              </>
            ) : (
              `${active.length} active jobs in progress`
            )}
          </span>
          <span className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-on-ink">
            Continue <ArrowRight size={14} />
          </span>
        </Link>
      )}

      {/* Controls */}
      <div className="mt-5 flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-3 shadow-sm md:flex-row md:flex-wrap md:items-center">
        <div className="flex items-center gap-2">
          <Segmented<Sort>
            value={sort}
            onChange={setSort}
            options={[
              { value: "smart", label: <><Sparkle size={14} weight="fill" /> Smart</>, title: "Distance, priority and waiting time combined" },
              { value: "nearest", label: "Nearest" },
              { value: "priority", label: "Priority" },
            ]}
          />
          <Tooltip
            content={
              <span>
                <b className="text-ink">Smart score</b> = {SCORE_WEIGHTS.distance * 100}% closeness + {SCORE_WEIGHTS.priority * 100}% priority + {SCORE_WEIGHTS.wait * 100}% waiting time. An urgent request a little further away can beat a normal one next door.
              </span>
            }
          >
            <button className="grid h-8 w-8 place-items-center rounded-lg text-faint hover:text-ink" aria-label="How Smart sorting works">
              <Info size={16} />
            </button>
          </Tooltip>
        </div>

        <div className="scroll-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 md:mx-0 md:px-0">
          {(["ALL", "URGENT", "HIGH", "NORMAL"] as PFilter[]).map((p) => (
            <button
              key={p}
              onClick={() => setFilter(p)}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors",
                filter === p
                  ? p === "URGENT"
                    ? "border-urgent bg-urgent text-on-urgent"
                    : p === "HIGH"
                      ? "border-high bg-high text-on-high"
                      : "border-ink bg-ink text-bg"
                  : "border-line text-ink-2 hover:border-line-strong",
              )}
            >
              {p === "ALL" ? "All" : p === "URGENT" ? "Urgent" : p === "HIGH" ? "High" : "Normal"}
              <span className={cn("font-mono text-[11px] tnum", filter === p ? "opacity-80" : "text-faint")}>{counts[p]}</span>
            </button>
          ))}
        </div>

        <label className="flex min-w-[200px] flex-1 items-center gap-3 md:max-w-[300px]">
          <span className="text-[12.5px] whitespace-nowrap text-muted">Radius</span>
          <input type="range" min={1} max={25} step={1} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="range flex-1" aria-label="Search radius in km" />
          <span className="w-12 text-right font-mono text-[13px] text-ink tnum">{radius} km</span>
        </label>

        <div className="flex items-center gap-2 md:ml-auto">
          <Segmented
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "cards", label: <ListBullets size={15} />, title: "Cards" },
              { value: "table", label: <Table size={15} />, title: "Decision table" },
            ]}
          />
          <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => setMobileMap((v) => !v)}>
            <MapTrifold size={15} /> {mobileMap ? "List" : "Map"}
          </Button>
        </div>
      </div>

      {!online && me?.rider?.canWork && (
        <div className="mt-4 flex items-center gap-3 rounded-[12px] border border-high-line bg-high-soft px-4 py-3 text-[13px] text-high">
          <WifiSlash size={17} />
          You&apos;re offline. Go online to accept requests.
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(380px,0.85fr)]">
        <div className={cn("min-w-0", mobileMap && "hidden lg:block")}>
          {error ? (
            <div className="panel">
              <EmptyState icon={<WifiSlash size={22} />} title="Couldn't load requests" body={(error as Error).message} />
            </div>
          ) : isLoading || !position ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-36 rounded-[14px]" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="panel">
              <EmptyState
                icon={<MapTrifold size={22} />}
                title={filter === "ALL" ? `No open requests within ${radius} km` : `No ${filter.toLowerCase()} requests nearby`}
                body={filter === "ALL" ? "Widen the radius or move closer to the city centre. New requests appear here instantly." : "Switch the filter to see everything nearby."}
                action={radius < 25 ? <Button onClick={() => setRadius(Math.min(25, radius + 5))}>Widen to {Math.min(25, radius + 5)} km</Button> : undefined}
              />
            </div>
          ) : view === "table" ? (
            <DecisionTable items={items} onAccept={onAccept} pending={accept.isPending ? accept.variables : undefined} online={online} taken={taken} onHover={setHover} />
          ) : (
            <motion.ul layout className="space-y-3">
              <AnimatePresence initial={false} mode="popLayout">
                {items.map((o, i) => (
                  <RequestCard
                    key={o.id}
                    order={o}
                    rank={i + 1}
                    best={o.id === best?.id}
                    online={online}
                    taken={taken[o.id]}
                    accepting={accept.isPending && accept.variables === o.id}
                    onAccept={() => onAccept(o)}
                    onHover={setHover}
                  />
                ))}
              </AnimatePresence>
            </motion.ul>
          )}
        </div>

        <div className={cn("lg:sticky lg:top-6 lg:block lg:self-start", !mobileMap && "hidden")}>
          <div className="panel overflow-hidden">
            <LiveMap
              markers={markers}
              circle={position ? { center: position, radiusKm: radius } : null}
              className="h-[60dvh] lg:h-[calc(100dvh-220px)] lg:min-h-[480px]"
              fitKey={`${radius}:${position?.lat.toFixed(3)},${position?.lng.toFixed(3)}`}
              padding={30}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function ScoreChip({ o }: { o: NearbyOrder }) {
  return (
    <Tooltip
      content={
        <div className="w-52 space-y-1.5">
          <p className="font-medium text-ink">Why this score</p>
          {[
            ["Closeness", o.score.distance, SCORE_WEIGHTS.distance * 100],
            ["Priority", o.score.priority, SCORE_WEIGHTS.priority * 100],
            ["Waiting time", o.score.wait, SCORE_WEIGHTS.wait * 100],
          ].map(([k, v, max]) => (
            <div key={k as string} className="flex items-center gap-2 text-xs">
              <span className="w-20 text-muted">{k}</span>
              <span className="h-1 flex-1 overflow-hidden rounded-full">
                <span className="block h-full rounded-full bg-ink" style={{ width: `${((v as number) / (max as number)) * 100}%` }} />
              </span>
              <span className="w-12 text-right font-mono tnum text-ink">
                {v}/{max}
              </span>
            </div>
          ))}
        </div>
      }
    >
      <span className="inline-flex h-[22px] cursor-help items-center gap-1 rounded-full border border-line px-2 font-mono text-[11.5px] text-ink-2 tnum">
        <Sparkle size={11} weight="fill" className="text-accent-text" />
        {o.score.total}
      </span>
    </Tooltip>
  );
}

function RequestCard({
  order: o,
  rank,
  best,
  online,
  taken,
  accepting,
  onAccept,
  onHover,
}: {
  order: NearbyOrder;
  rank: number;
  best: boolean;
  online: boolean;
  taken?: string;
  accepting: boolean;
  onAccept: () => void;
  onHover: (id: number | null) => void;
}) {
  const sla = slaState(o.priority, o.waitingMin);
  return (
    <motion.li
      layout
      id={`req-${o.id}`}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 380, damping: 34 }}
      onMouseEnter={() => onHover(o.id)}
      onMouseLeave={() => onHover(null)}
      className={cn(
        "panel relative overflow-hidden",
        o.priority === "URGENT" && "animate-urgent-glow border-urgent-line",
        o.priority === "HIGH" && "border-high-line shadow-[inset_3px_0_0_var(--high)]",
        best && "ring-2 ring-accent",
      )}
    >
      {best && (
        <div className="flex items-center gap-1.5 bg-accent px-4 py-1 text-[11.5px] font-semibold text-accent-ink">
          <Sparkle size={12} weight="fill" /> Best pick for you right now
        </div>
      )}
      <div className="grid gap-4 p-4 sm:grid-cols-[96px_minmax(0,1fr)_auto] sm:items-center sm:p-5">
        <div className="flex items-baseline gap-2 sm:block">
          <p className="font-mono text-[26px] leading-none font-medium tracking-tight text-ink tnum">{formatKm(o.pickupDistanceKm)}</p>
          <p className="text-xs text-muted sm:mt-1.5">to pickup</p>
        </div>
        <div className="min-w-0">
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[12px] text-faint">#{rank}</span>
            <span className="font-mono text-[12.5px] text-muted">{o.code}</span>
            <PriorityBadge priority={o.priority} />
            <span className={cn("inline-flex items-center gap-1 text-xs", sla === "breached" ? "text-urgent" : sla === "risk" ? "text-high" : "text-muted")}>
              <Timer size={13} /> {o.waitingMin < 1 ? "just requested" : `waiting ${waitLabel(o.waitingMin)}`}
            </span>
            {o.timestamps.escalated && (
              <Tooltip content="Auto-escalated because it waited too long.">
                <span className="inline-flex items-center gap-0.5 text-xs text-high">
                  <Lightning size={12} weight="fill" /> escalated
                </span>
              </Tooltip>
            )}
          </div>
          <RouteSummary pickup={o.pickup.address} drop={o.drop.address} compact />
          <p className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
            <span>{formatKm(o.distanceKm)} trip</span>
            <span>{{ S: "Small", M: "Medium", L: "Large" }[o.packageSize]} · {o.weightKg} kg</span>
            {o.notes && <span className="truncate text-ink-2">“{o.notes}”</span>}
          </p>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3 sm:flex-col sm:items-end sm:border-0 sm:pt-0">
          <div className="text-left sm:text-right">
            <p className="font-mono text-[15px] font-medium text-ink tnum">{pkr(riderEarning(o.fare))}</p>
            <div className="mt-1 flex justify-end">
              <ScoreChip o={o} />
            </div>
          </div>
          {taken ? (
            <span className="max-w-40 text-right text-xs text-urgent">{taken}</span>
          ) : (
            <Button variant={best ? "accent" : "primary"} onClick={onAccept} loading={accepting} disabled={!online} className="min-w-28">
              Accept
            </Button>
          )}
        </div>
      </div>
    </motion.li>
  );
}

function DecisionTable({
  items,
  onAccept,
  pending,
  online,
  taken,
  onHover,
}: {
  items: NearbyOrder[];
  onAccept: (o: NearbyOrder) => void;
  pending?: number;
  online: boolean;
  taken: Record<number, string>;
  onHover: (id: number | null) => void;
}) {
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full min-w-[640px] text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th className="px-4 py-3 font-medium">Order</th>
            <th className="px-3 py-3 text-right font-medium">Distance</th>
            <th className="px-3 py-3 font-medium">Priority</th>
            <th className="px-3 py-3 text-right font-medium">Waiting</th>
            <th className="px-3 py-3 text-right font-medium">Score</th>
            <th className="px-3 py-3 text-right font-medium">You earn</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((o) => (
            <tr key={o.id} className={cn("transition-colors hover:bg-surface-2", priorityRowClass(o.priority))} onMouseEnter={() => onHover(o.id)} onMouseLeave={() => onHover(null)}>
              <td className="px-4 py-3">
                <p className="font-mono text-ink">{o.code}</p>
                <p className="max-w-[220px] truncate text-xs text-muted">{o.pickup.address.split(",")[0]}</p>
              </td>
              <td className="px-3 py-3 text-right font-mono text-ink tnum">{formatKm(o.pickupDistanceKm)}</td>
              <td className="px-3 py-3">
                <PriorityBadge priority={o.priority} />
              </td>
              <td className="px-3 py-3 text-right font-mono text-muted tnum">{waitLabel(o.waitingMin)}</td>
              <td className="px-3 py-3 text-right">
                <ScoreChip o={o} />
              </td>
              <td className="px-3 py-3 text-right font-mono text-ink tnum">{pkr(riderEarning(o.fare))}</td>
              <td className="px-4 py-3 text-right">
                {taken[o.id] ? (
                  <StatusBadge status="ACCEPTED" />
                ) : (
                  <Button size="sm" variant="primary" disabled={!online} loading={pending === o.id} onClick={() => onAccept(o)}>
                    Accept
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

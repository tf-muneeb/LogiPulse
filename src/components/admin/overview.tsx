"use client";

import { ArrowRight, ArrowUp, Gauge, IdentificationCard, Lightning, Motorcycle, Pulse, Timer, Warning } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { LiveIndicator } from "@/components/app/live-indicator";
import { PriorityBadge } from "@/components/app/order-bits";
import { PageHeader } from "@/components/app/shell";
import { LiveMap, type MapMarker } from "@/components/map/live-map";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { useFeed, useOverview, useRiders } from "@/lib/client/hooks";
import type { Overview } from "@/lib/client/types";
import { PICKUP_SLA_MIN, PRIORITY_LABEL, STATUS_LABEL, STATUSES, type Priority } from "@/lib/domain";
import { pkr, timeAgo } from "@/lib/format";
import { describeEvent, Num, SectionTitle } from "./bits";
import { PeakSimulator } from "./peak-simulator";

export function AdminOverview() {
  const { data, isLoading, error, refetch } = useOverview();
  const router = useRouter();
  const params = useSearchParams();
  const simOpen = params.get("simulate") === "1";
  const setSim = (open: boolean) => router.replace(open ? "/admin?simulate=1" : "/admin", { scroll: false });

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            Operations <LiveIndicator className="mt-0.5" />
          </span>
        }
        description="Every request, rider and escalation across Karachi, updating as it happens."
        actions={
          <>
            <Link href="/admin/orders?status=OPEN">
              <Button variant="secondary">
                Open orders <ArrowRight size={14} />
              </Button>
            </Link>
            <Button variant="primary" onClick={() => setSim(true)}>
              <Lightning size={15} weight="fill" className="text-accent-on-ink" /> Simulate peak hour
            </Button>
          </>
        }
      />
      <PeakSimulator open={simOpen} onOpenChange={setSim} />

      {error ? (
        <div className="panel mt-6">
          <EmptyState icon={<Pulse size={22} />} title="Couldn't load operations data" body={(error as Error).message} action={<Button onClick={() => refetch()}>Try again</Button>} />
        </div>
      ) : isLoading || !data ? (
        <OverviewSkeleton />
      ) : (
        <Loaded data={data} />
      )}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="mt-6 space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="panel space-y-3 p-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-9 w-16" />
            <Skeleton className="h-1.5 w-full" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Skeleton className="h-[460px] rounded-[14px]" />
        <Skeleton className="h-[460px] rounded-[14px]" />
      </div>
    </div>
  );
}

function Loaded({ data }: { data: Overview }) {
  return (
    <div className="mt-6 space-y-4">
      <PriorityStrip data={data} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <CityMap data={data} />
        <SlaRadar data={data} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <TodayPanel data={data} />
        <HourlyPanel data={data} />
        <MatrixPanel data={data} className="lg:col-span-2 xl:col-span-1" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <ZonesPanel data={data} />
        <FeedPanel />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Day 2: live priority counters. The first thing ops sees at peak hours.
 * ------------------------------------------------------------------------- */

const PRIO_STYLE: Record<Priority, { ring: string; dot: string; text: string; bar: string }> = {
  URGENT: { ring: "border-urgent-line bg-urgent-soft/40", dot: "bg-urgent", text: "text-urgent", bar: "bg-urgent" },
  HIGH: { ring: "border-high-line bg-high-soft/40", dot: "bg-high", text: "text-high", bar: "bg-high" },
  NORMAL: { ring: "border-line bg-surface", dot: "bg-ink", text: "text-ink", bar: "bg-ink" },
};

function PriorityStrip({ data }: { data: Overview }) {
  const totalPending = data.priorityPending.URGENT + data.priorityPending.HIGH + data.priorityPending.NORMAL;
  const { surge, riders } = data;
  const idle = Math.max(0, riders.online - riders.busy);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {(["URGENT", "HIGH", "NORMAL"] as Priority[]).map((p) => {
        const s = PRIO_STYLE[p];
        const pending = data.priorityPending[p];
        const open = data.priorityOpen[p];
        const urgentPulse = p === "URGENT" && pending > 0;
        return (
          <Link
            key={p}
            href={`/admin/orders?status=OPEN&priority=${p}`}
            className={cn(
              "group relative overflow-hidden rounded-[14px] border p-4 transition-shadow hover:shadow-md",
              pending > 0 ? s.ring : "border-line bg-surface",
              urgentPulse && "animate-[urgent-glow_2.4s_ease-in-out_infinite]",
              p === "NORMAL" && "col-span-2 lg:col-span-1",
            )}
          >
            <div className="flex items-center justify-between">
              <span className={cn("flex items-center gap-2 text-[13px] font-medium", pending > 0 ? s.text : "text-muted")}>
                <span className={cn("h-2 w-2 rounded-full", s.dot, urgentPulse && "animate-pulse")} />
                {PRIORITY_LABEL[p]} waiting
              </span>
              <ArrowRight size={14} className="text-faint transition-transform group-hover:translate-x-0.5" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <Num value={pending} className={cn("font-mono text-[34px] font-medium leading-none tracking-tight", pending > 0 ? s.text : "text-ink")} />
              <span className="text-xs text-muted">
                <span className="tnum">{open}</span> open in total
              </span>
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-3">
              <motion.div
                className={cn("h-full rounded-full", s.bar)}
                initial={{ width: 0 }}
                animate={{ width: `${totalPending ? (pending / totalPending) * 100 : 0}%` }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
            <p className="mt-2 text-[11.5px] text-faint">Pickup target {PICKUP_SLA_MIN[p]} min</p>
          </Link>
        );
      })}

      <div className="col-span-2 rounded-[14px] border border-line bg-ink p-4 text-bg lg:col-span-1">
        <div className="flex items-center justify-between text-[13px] font-medium text-bg/70">
          <span className="flex items-center gap-2">
            <Motorcycle size={15} /> Supply vs demand
          </span>
          <Tooltip content="Fares rise automatically when pending requests outnumber free riders, to pull more riders online.">
            <span
              className={cn(
                "rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold",
                surge.surge > 1 ? "bg-accent text-accent-ink" : "bg-bg/10 text-bg/80",
              )}
            >
              {surge.surge > 1 ? `${surge.surge.toFixed(2)}x surge` : "No surge"}
            </span>
          </Tooltip>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <Num value={riders.online} className="font-mono text-[34px] font-medium leading-none tracking-tight" />
          <span className="text-xs text-bg/60">riders online of {riders.total}</span>
        </div>
        <div className="mt-3 flex h-1 gap-0.5 overflow-hidden rounded-full">
          <motion.span className="h-full rounded-full bg-accent-on-ink" animate={{ flexGrow: riders.busy || 0.0001 }} />
          <motion.span className="h-full rounded-full bg-bg/30" animate={{ flexGrow: idle || 0.0001 }} />
        </div>
        <p className="mt-2 flex gap-3 text-[11.5px] text-bg/60">
          <span>
            <span className="tnum text-bg">{riders.busy}</span> on a job
          </span>
          <span>
            <span className="tnum text-bg">{idle}</span> free
          </span>
          <span>
            <span className="tnum text-bg">{totalPending}</span> waiting
          </span>
        </p>
        {riders.pendingVerification > 0 && (
          <Link
            href="/admin/riders"
            className="mt-3 flex items-center gap-2 rounded-[10px] bg-bg/10 px-2.5 py-2 text-[11.5px] text-bg transition-colors hover:bg-bg/20"
          >
            <IdentificationCard size={14} />
            <span className="min-w-0 flex-1">
              <span className="tnum font-medium">{riders.pendingVerification}</span> rider{riders.pendingVerification === 1 ? "" : "s"} waiting on a document check
            </span>
            <ArrowRight size={13} />
          </Link>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */

function CityMap({ data }: { data: Overview }) {
  const { data: riders } = useRiders();
  const router = useRouter();
  const markers = useMemo<MapMarker[]>(() => {
    const zoneMax = Math.max(1, ...data.zones.map((z) => z.n));
    const zones: MapMarker[] = data.zones.map((z) => ({
      id: `z-${z.name}`,
      kind: "zone",
      lat: z.lat,
      lng: z.lng,
      size: 36 + (z.n / zoneMax) * 70,
      priority: z.urgent / z.n > 0.35 ? "URGENT" : undefined,
    }));
    const pins: MapMarker[] = data.pins.map((p) => ({
      id: `o-${p.id}`,
      kind: "order",
      lat: p.lat,
      lng: p.lng,
      priority: p.priority,
      onClick: () => router.push(`/admin/orders?order=${p.id}`),
    }));
    const rs: MapMarker[] = (riders ?? [])
      .filter((r) => r.isOnline && r.lat != null && r.lng != null)
      .map((r) => ({ id: `r-${r.id}`, kind: "rider", lat: r.lat!, lng: r.lng!, active: r.activeJobs > 0, dim: r.activeJobs === 0 }));
    return [...zones, ...pins, ...rs];
  }, [data, riders, router]);

  return (
    <section className="panel relative overflow-hidden">
      <LiveMap markers={markers} className="h-[380px] sm:h-[460px]" fitKey="city" padding={40} />
      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto rounded-[10px] border border-line bg-surface/95 px-3 py-2 shadow-md backdrop-blur">
          <p className="text-[13px] font-semibold text-ink">Live city view</p>
          <p className="text-[11.5px] text-muted">Halos show where demand is building</p>
        </div>
        <div className="pointer-events-auto flex flex-wrap gap-x-3 gap-y-1 rounded-[10px] border border-line bg-surface/95 px-3 py-2 text-[11.5px] text-ink-2 shadow-md backdrop-blur">
          <Legend className="border-urgent">Urgent</Legend>
          <Legend className="border-high">High</Legend>
          <Legend className="border-ink">Normal</Legend>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-surface bg-ink ring-2 ring-accent/60" /> Rider
          </span>
        </div>
      </div>
    </section>
  );
}

function Legend({ className, children }: { className: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("h-2.5 w-2.5 rounded-full border-2 bg-surface", className)} />
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------------- */

function SlaRadar({ data }: { data: Overview }) {
  const breached = data.sla.filter((s) => s.state === "breached").length;
  return (
    <section className="panel flex min-h-0 flex-col">
      <div className="border-b border-line px-4 py-3.5">
        <SectionTitle
          aside={
            breached > 0 ? (
              <span className="flex items-center gap-1 font-medium text-urgent">
                <Warning size={13} weight="fill" /> {breached} past target
              </span>
            ) : null
          }
        >
          <span className="flex items-center gap-2">
            <Timer size={15} /> Pickup SLA radar
          </span>
        </SectionTitle>
        <p className="mt-1 text-xs text-muted">Waiting requests closest to missing their pickup target. Waiting orders escalate on their own.</p>
      </div>
      {data.sla.length === 0 ? (
        <div className="grid flex-1 place-items-center px-6 py-10 text-center">
          <div>
            <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-ok-soft text-ok">
              <Gauge size={20} />
            </span>
            <p className="mt-3 text-sm font-medium text-ink">Every request is on time</p>
            <p className="mt-1 text-xs text-muted">Nothing is close to its pickup target.</p>
          </div>
        </div>
      ) : (
        <ul className="scroll-thin min-h-0 flex-1 divide-y divide-line overflow-y-auto xl:max-h-[400px]">
          <AnimatePresence initial={false}>
            {data.sla.map((s) => {
              const ratio = Math.min(1, s.waitingMin / s.slaMin);
              return (
                <motion.li key={s.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Link href={`/admin/orders?order=${s.id}`} className="block px-4 py-3 hover:bg-surface-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[12.5px] font-medium text-ink">{s.code}</span>
                      <PriorityBadge priority={s.priority} />
                      {s.escalated && (
                        <span className="flex items-center gap-0.5 text-[11px] text-high">
                          <ArrowUp size={10} weight="bold" /> escalated
                        </span>
                      )}
                      <span className={cn("ml-auto font-mono text-[12px] tnum", s.state === "breached" ? "text-urgent" : "text-high")}>
                        {s.waitingMin}m / {s.slaMin}m
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[12.5px] text-muted">{s.pickupAddress}</p>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3">
                      <div className={cn("h-full rounded-full", s.state === "breached" ? "bg-urgent" : "bg-high")} style={{ width: `${ratio * 100}%` }} />
                    </div>
                  </Link>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------------- */

function TodayPanel({ data }: { data: Overview }) {
  const t = data.today;
  const completion = t.created ? (t.delivered / t.created) * 100 : 0;
  const rows = [
    { k: "Requests", v: <Num value={t.created} /> },
    { k: "Delivered", v: <Num value={t.delivered} /> },
    { k: "Revenue", v: <Num value={t.revenue} format={pkr} /> },
    { k: "Avg. time to accept", v: <Num value={t.avgPickupWaitMin} format={(n) => `${n.toFixed(1)} min`} /> },
    { k: "Avg. delivery time", v: <Num value={t.avgDeliveryMin} format={(n) => `${Math.round(n)} min`} /> },
    { k: "Cancelled", v: <Num value={t.cancelled} /> },
  ];
  return (
    <section className="panel p-4">
      <SectionTitle aside="Last 24 hours">Today</SectionTitle>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4">
        {rows.map((r) => (
          <div key={r.k}>
            <dt className="text-xs text-muted">{r.k}</dt>
            <dd className="mt-0.5 font-mono text-[19px] font-medium tracking-tight text-ink">{r.v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5">
        <div className="flex justify-between text-xs text-muted">
          <span>Completion rate</span>
          <span className="font-mono tnum text-ink">{completion.toFixed(0)}%</span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
          <motion.div className="h-full rounded-full bg-ok" initial={{ width: 0 }} animate={{ width: `${completion}%` }} transition={{ duration: 0.8 }} />
        </div>
      </div>
    </section>
  );
}

function HourlyPanel({ data }: { data: Overview }) {
  const buckets = useMemo(() => {
    const map = new Map(data.hourly.map((h) => [h.hour.slice(0, 13), h]));
    const base = new Date(data.generatedAt);
    base.setUTCMinutes(0, 0, 0);
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(base.getTime() - (11 - i) * 3600_000);
      const h = map.get(d.toISOString().slice(0, 13));
      return { at: d, n: h?.n ?? 0, urgent: h?.urgent ?? 0 };
    });
  }, [data.hourly, data.generatedAt]);
  const max = Math.max(4, ...buckets.map((b) => b.n));
  const peak = buckets.reduce((a, b) => (b.n > a.n ? b : a), buckets[0]);
  const fmt = (d: Date) => d.toLocaleTimeString("en-PK", { hour: "numeric", hour12: true }).replace(" ", "").toLowerCase();

  return (
    <section className="panel flex flex-col p-4">
      <SectionTitle aside={peak.n > 0 ? <>Peak {fmt(peak.at)}</> : null}>Requests per hour</SectionTitle>
      <div className="mt-4 flex h-[150px] items-end gap-1.5">
        {buckets.map((b, i) => (
          <Tooltip key={i} content={`${fmt(b.at)}: ${b.n} requests${b.urgent ? `, ${b.urgent} urgent` : ""}`}>
            <div className="flex h-full flex-1 flex-col justify-end">
              <motion.div
                className={cn("flex w-full flex-col justify-end overflow-hidden rounded-[4px]", i === buckets.length - 1 ? "bg-accent" : "bg-ink/85")}
                initial={{ height: 0 }}
                animate={{ height: `${Math.max(b.n ? 4 : 1.5, (b.n / max) * 100)}%` }}
                transition={{ duration: 0.6, delay: i * 0.025, ease: [0.16, 1, 0.3, 1] }}
              >
                {b.urgent > 0 && <span className="w-full bg-urgent" style={{ height: `${(b.urgent / b.n) * 100}%` }} />}
              </motion.div>
            </div>
          </Tooltip>
        ))}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[10.5px] text-faint">
        <span>{fmt(buckets[0].at)}</span>
        <span>{fmt(buckets[6].at)}</span>
        <span>now</span>
      </div>
      <p className="mt-auto flex items-center gap-3 pt-3 text-[11.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-ink/85" /> All
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-urgent" /> Urgent share
        </span>
      </p>
    </section>
  );
}

function MatrixPanel({ data, className }: { data: Overview; className?: string }) {
  const cols: Priority[] = ["URGENT", "HIGH", "NORMAL"];
  const max = Math.max(1, ...STATUSES.flatMap((s) => cols.map((p) => data.matrix[s]?.[p] ?? 0)));
  return (
    <section className={cn("panel p-4", className)}>
      <SectionTitle aside="All time">Status by priority</SectionTitle>
      <table className="mt-3 w-full text-[12.5px]">
        <thead>
          <tr className="text-left text-[11px] text-faint">
            <th className="pb-2 font-medium">Status</th>
            {cols.map((c) => (
              <th key={c} className="pb-2 text-right font-medium">
                {PRIORITY_LABEL[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {STATUSES.map((s) => (
            <tr key={s} className="border-t border-line">
              <td className="py-1.5 pr-2 text-ink-2">{STATUS_LABEL[s]}</td>
              {cols.map((p) => {
                const n = data.matrix[s]?.[p] ?? 0;
                const tint = p === "URGENT" ? "var(--urgent)" : p === "HIGH" ? "var(--high)" : "var(--ink)";
                return (
                  <td key={p} className="py-1 text-right">
                    <Link
                      href={`/admin/orders?status=${s}&priority=${p}`}
                      className="inline-block min-w-[44px] rounded-[6px] px-2 py-1 font-mono tnum text-ink hover:ring-1 hover:ring-line-strong"
                      style={{ background: n ? `color-mix(in oklab, ${tint} ${6 + (n / max) * 26}%, transparent)` : undefined }}
                    >
                      {n || <span className="text-faint">0</span>}
                    </Link>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/* ------------------------------------------------------------------------- */

function ZonesPanel({ data }: { data: Overview }) {
  const top = data.zones.slice(0, 7);
  const max = Math.max(1, ...top.map((z) => z.n));
  return (
    <section className="panel p-4">
      <SectionTitle aside="Open orders by pickup area">Demand hotspots</SectionTitle>
      {top.length === 0 ? (
        <p className="mt-6 text-sm text-muted">No open orders right now.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {top.map((z, i) => (
            <li key={z.name}>
              <div className="flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2 text-ink">
                  <span className="w-4 font-mono text-[11px] text-faint">{i + 1}</span>
                  {z.name}
                </span>
                <span className="flex items-center gap-2 font-mono text-[12px] tnum">
                  {z.urgent > 0 && <span className="text-urgent">{z.urgent} urgent</span>}
                  <span className="text-ink">{z.n}</span>
                </span>
              </div>
              <div className="mt-1.5 ml-6 flex h-1.5 overflow-hidden rounded-full bg-surface-3">
                <motion.span className="h-full bg-urgent" initial={{ width: 0 }} animate={{ width: `${(z.urgent / max) * 100}%` }} />
                <motion.span className="h-full bg-ink/80" initial={{ width: 0 }} animate={{ width: `${((z.n - z.urgent) / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FeedPanel() {
  const { data: feed, isLoading } = useFeed();
  return (
    <section className="panel flex min-h-0 flex-col">
      <div className="border-b border-line px-4 py-3.5">
        <SectionTitle aside={<LiveIndicator withLabel={false} />}>Activity</SectionTitle>
      </div>
      {isLoading ? (
        <div className="space-y-3 p-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </div>
      ) : (
        <ul className="scroll-thin max-h-[360px] min-h-0 overflow-y-auto px-2 py-2">
          <AnimatePresence initial={false}>
            {(feed ?? []).slice(0, 30).map((e) => {
              const d = describeEvent(e);
              return (
                <motion.li
                  key={e.id}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25 }}
                  className="flex items-start gap-2.5 rounded-[9px] px-2 py-1.5 hover:bg-surface-2"
                >
                  <span className={cn("mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full", d.tone)}>{d.icon}</span>
                  {e.orderId ? (
                    <Link href={`/admin/orders?order=${e.orderId}`} className="min-w-0 flex-1 pt-0.5 text-[13px] leading-snug text-ink-2">
                      {d.text}
                    </Link>
                  ) : (
                    <span className="min-w-0 flex-1 pt-0.5 text-[13px] leading-snug text-ink-2">{d.text}</span>
                  )}
                  <span className="shrink-0 pt-1 text-[11px] text-faint tnum">{timeAgo(e.at)}</span>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

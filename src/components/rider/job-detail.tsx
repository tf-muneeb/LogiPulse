"use client";

import { ArrowLeft, ArrowUUpLeft, Car, CheckCircle, NavigationArrow, Phone, Play, Stop, X } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PriorityBadge, StatusBadge, StatusProgress } from "@/components/app/order-bits";
import { ChatPanel } from "@/components/orders/chat-panel";
import { OrderMap, useOrderLegs } from "@/components/orders/order-map";
import { OrderTimeline } from "@/components/orders/order-timeline";
import { RouteSummary } from "@/components/orders/route-summary";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { ApiClientError, api } from "@/lib/client/api";
import { useAction, useOrder, useRoute } from "@/lib/client/hooks";
import type { OrderDetail } from "@/lib/client/types";
import { parseOrderCode, RIDER_ACTION_LABEL, RIDER_NEXT, STATUS_LABEL, riderEarning } from "@/lib/domain";
import { pkr } from "@/lib/format";
import { formatKm, haversineKm, pathDistances, pointAlongPath, straightPath, type LatLng } from "@/lib/geo";
import { useRiderLocation } from "./rider-location";

export function JobDetail() {
  const { id } = useParams<{ id: string }>();
  const orderId = parseOrderCode(id ?? "");
  const { data: order, isLoading, error } = useOrder(orderId ?? 0, { poll: 10_000 });
  if (error || !orderId)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="panel">
          <EmptyState icon={<X size={22} />} title="Job not found" body="It may have been reassigned or cancelled." action={<Link href="/rider/jobs"><Button>My jobs</Button></Link>} />
        </div>
      </div>
    );
  if (isLoading || !order)
    return (
      <div className="mx-auto max-w-[1240px] px-4 py-6 lg:px-8">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="mt-5 h-[420px] rounded-[14px]" />
      </div>
    );
  return <JobView order={order} />;
}

function JobView({ order: o }: { order: OrderDetail }) {
  const { position, setSimulated } = useRiderLocation();
  // `?tab=chat` is where the "unread messages" box on the rider's main screen lands.
  const wantsChat = useSearchParams().get("tab") === "chat";
  const [tab, setTab] = useState<"job" | "chat">(wantsChat ? "chat" : "job");
  const [otpOpen, setOtpOpen] = useState(false);
  const next = RIDER_NEXT[o.status];
  const mine = o.status !== "PENDING";
  const legs = useOrderLegs(o, position);
  const eta = legs.enRoute ? legs.delivery?.durationMin : legs.beforePickup ? legs.approach?.durationMin : null;
  const target = o.status === "ACCEPTED" ? o.pickup : o.drop;

  const advance = useAction(
    (v: { to: string; otp?: string }) => api(`/api/orders/${o.id}/status`, { method: "POST", json: v }),
    {
      silent: true,
      success: (_r, v) => (v.to === "DELIVERED" ? "Delivered. Nice work." : `Marked as ${STATUS_LABEL[v.to as keyof typeof STATUS_LABEL].toLowerCase()}`),
      onSuccess: (_r, v) => {
        if (v.to === "DELIVERED") setOtpOpen(false);
      },
    },
  );
  const release = useAction(() => api(`/api/orders/${o.id}/release`, { method: "POST" }), { success: "Job released back to the pool" });

  const onAdvance = () => {
    if (!next) return;
    if (next === "DELIVERED") setOtpOpen(true);
    else advance.mutate({ to: next }, { onError: (e) => toast.error(e.message) });
  };

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/rider/jobs" className="-ml-2 grid h-9 w-9 place-items-center rounded-[10px] text-muted hover:bg-surface-3 hover:text-ink" aria-label="Back">
          <ArrowLeft size={18} />
        </Link>
        <h1 className="font-mono text-lg font-medium text-ink">{o.code}</h1>
        <PriorityBadge priority={o.priority} />
        <StatusBadge status={o.status} />
        {o.status === "ACCEPTED" && (
          <Button size="sm" variant="ghost" className="ml-auto" loading={release.isPending} onClick={() => release.mutate(undefined)}>
            <ArrowUUpLeft size={15} /> Release job
          </Button>
        )}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="panel overflow-hidden">
            <OrderMap order={o} riderPosition={position} selfIsRider riderLabel="You" className="h-[300px] sm:h-[400px]" />
            {next && mine && (
              <div className="flex flex-col gap-4 border-t border-line p-4 sm:flex-row sm:items-center sm:p-5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted">{o.status === "ACCEPTED" ? "Next stop: pickup" : "Next stop: drop-off"}</p>
                  <p className="mt-0.5 truncate text-[15px] font-semibold text-ink">{target.address}</p>
                  <p className="mt-0.5 text-[13px] text-muted">
                    {eta != null ? `${eta} min drive` : "Calculating route"}
                    {position && ` · ${formatKm(haversineKm(position, target))} away`}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/rider/jobs/${o.id}/navigate`}
                    className="inline-flex h-12 items-center gap-2 rounded-[10px] border border-line bg-surface px-4 text-sm font-medium text-ink shadow-sm hover:bg-surface-2"
                  >
                    <NavigationArrow size={16} weight="fill" /> Navigate
                  </Link>
                  <Button variant="accent" size="lg" className="flex-1 sm:flex-none" onClick={onAdvance} loading={advance.isPending && !otpOpen}>
                    {RIDER_ACTION_LABEL[o.status]}
                  </Button>
                </div>
              </div>
            )}
            {o.status === "DELIVERED" && (
              <div className="flex items-center gap-3 border-t border-line bg-ok-soft p-5 text-ok">
                <CheckCircle size={22} weight="fill" />
                <p className="text-sm font-medium">Delivered. You earned {pkr(riderEarning(o.fare))} on this job.</p>
              </div>
            )}
          </div>

          {(o.status === "ACCEPTED" || o.status === "PICKED_UP" || o.status === "IN_TRANSIT") && (
            <DriveSimulator from={position} order={o} onPosition={setSimulated} />
          )}

          <Segmented
            className="w-full lg:hidden"
            value={tab}
            onChange={setTab}
            options={[
              { value: "job", label: "Job" },
              { value: "chat", label: "Chat" },
            ]}
          />

          <div className={cn("grid gap-5 md:grid-cols-2", tab !== "job" && "hidden lg:grid")}>
            <section className="panel p-5">
              <h2 className="mb-4 text-[15px] font-semibold text-ink">Job</h2>
              <RouteSummary pickup={o.pickup.address} drop={o.drop.address} pickupMeta={o.customer ? `From ${o.customer.name}` : undefined} dropMeta={o.recipient.phone ? `To ${o.recipient.name} · ${o.recipient.phone}` : `To ${o.recipient.name}`} />
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4 text-[13px]">
                <Stat k="Trip" v={formatKm(o.distanceKm)} />
                <Stat k="Package" v={`${o.packageSize} · ${o.weightKg} kg`} />
                <Stat k="You earn" v={pkr(riderEarning(o.fare))} />
              </div>
              {o.notes && <p className="mt-4 rounded-[10px] bg-surface-2 px-3 py-2.5 text-[13px] text-ink-2">“{o.notes}”</p>}
              <div className="mt-4 flex items-center gap-3 border-t border-line pt-4">
                <Avatar name={o.recipient.name} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium text-ink">{o.recipient.name}</p>
                  <p className="text-xs text-muted">Recipient · has the delivery code</p>
                </div>
                {o.recipient.phone && (
                  <a href={`tel:${o.recipient.phone.replace(/\s/g, "")}`} className="grid h-9 w-9 place-items-center rounded-full border border-line hover:bg-surface-3" aria-label="Call recipient">
                    <Phone size={16} />
                  </a>
                )}
              </div>
            </section>
            <section className="panel p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-ink">Progress</h2>
                <StatusProgress status={o.status} className="w-24" />
              </div>
              <OrderTimeline status={o.status} timestamps={o.timestamps} events={o.timeline} />
            </section>
          </div>
        </div>

        <section className={cn("panel h-[520px] overflow-hidden lg:sticky lg:top-6 lg:h-[calc(100dvh-120px)] lg:max-h-[720px]", tab !== "chat" && "hidden lg:block")}>
          <ChatPanel
            orderId={o.id}
            counterpart={o.customer?.name}
            className="h-full"
            closedReason={o.status === "DELIVERED" ? "Delivered. This conversation is now closed." : o.status === "CANCELLED" ? "This order was cancelled." : undefined}
          />
        </section>
      </div>

      <OtpDialog
        open={otpOpen}
        onOpenChange={setOtpOpen}
        recipient={o.recipient.name}
        loading={advance.isPending}
        onSubmit={(otp, fail) =>
          advance.mutate(
            { to: "DELIVERED", otp },
            { onError: (e) => (e instanceof ApiClientError && e.status === 400 ? fail(e.message) : toast.error(e.message)) },
          )
        }
      />
    </div>
  );
}

function OtpDialog({
  open,
  onOpenChange,
  recipient,
  loading,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  recipient: string;
  loading: boolean;
  onSubmit: (otp: string, fail: (msg: string) => void) => void;
}) {
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [error, setError] = useState<string | null>(null);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // Reset the code each time the dialog opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDigits(["", "", "", ""]);
      setError(null);
    }
  }
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => refs.current[0]?.focus(), 50);
    return () => clearTimeout(t);
  }, [open]);
  const code = digits.join("");
  const set = (i: number, v: string) => {
    const clean = v.replace(/\D/g, "");
    if (clean.length > 1) {
      // Paste of the full code.
      const all = clean.slice(0, 4).split("");
      setDigits([0, 1, 2, 3].map((k) => all[k] ?? ""));
      refs.current[Math.min(all.length, 3)]?.focus();
      return;
    }
    setDigits((d) => d.map((x, k) => (k === i ? clean : x)));
    setError(null);
    if (clean && i < 3) refs.current[i + 1]?.focus();
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Enter delivery code" description={`Ask ${recipient.split(" ")[0]} for the 4-digit code shown in their tracking screen.`}>
        <form
          className="space-y-5 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 4) onSubmit(code, setError);
          }}
        >
          <div className="flex justify-center gap-2.5">
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                value={d}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                aria-label={`Digit ${i + 1}`}
                onChange={(e) => set(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !d && i > 0) refs.current[i - 1]?.focus();
                }}
                className={cn(
                  "h-16 w-14 rounded-[12px] border bg-surface text-center font-mono text-2xl font-semibold text-ink outline-none transition-[border-color,box-shadow] focus:border-ink/50 focus:shadow-[var(--ring)]",
                  error ? "border-urgent" : "border-line-strong",
                )}
              />
            ))}
          </div>
          {error && <p className="text-center text-[13px] text-urgent">{error}</p>}
          <Button type="submit" variant="accent" size="lg" className="w-full" disabled={code.length !== 4} loading={loading}>
            Confirm delivery
          </Button>
          <p className="text-center text-xs text-muted">The code proves the parcel reached the right person.</p>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Demo driver: walks the rider along the real road route to the next stop at a constant
 * speed, reporting each position to the shared rider-location state. Everything that reads
 * the rider's position (this map, the customer's screen, the public tracking link, the ops
 * city view) follows along, because the simulator writes to the same place GPS does.
 */
function DriveSimulator({ from, order, onPosition }: { from: LatLng | null; order: OrderDetail; onPosition: (p: LatLng | null) => void }) {
  const [running, setRunning] = useState(false);
  // The start point is frozen when the drive begins, so the route doesn't refetch as the marker moves.
  const [start, setStart] = useState<LatLng | null>(null);
  const [speed, setSpeed] = useState(2);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState(order.status);
  if (phase !== order.status) {
    // The job advanced (pickup confirmed, delivery completed): the old leg is finished.
    setPhase(order.status);
    setRunning(false);
    setStart(null);
    setProgress(0);
  }
  const target = order.status === "ACCEPTED" ? order.pickup : order.drop;
  const { data: route, isFetching, isError } = useRoute(start, start ? target : null);

  // A rider is never stranded by a missing Directions answer: fall back to the straight line.
  const drive = useMemo(() => {
    const path = route?.path && route.path.length > 1 ? route.path : start && (isError || route === null) ? straightPath(start, target, 48) : null;
    if (!path) return null;
    const cumulative = pathDistances(path);
    const totalKm = cumulative[cumulative.length - 1];
    return totalKm > 0.005 ? { path, cumulative, totalKm } : null;
  }, [route, isError, start, target]);

  // The callback identity must not change mid-drive, so the interval below is never restarted.
  const report = useRef(onPosition);
  useEffect(() => {
    report.current = onPosition;
  });

  const speedRef = useRef(speed);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    if (!running || !drive) return;
    const { path, cumulative, totalKm } = drive;
    // ~10 s for a 1 km hop up to a minute for a long cross-city leg, divided by the chosen speed.
    const baseMs = Math.min(60_000, Math.max(9_000, totalKm * 4_500));
    const tickMs = 600;
    let elapsed = 0;
    const timer = setInterval(() => {
      elapsed += tickMs * speedRef.current;
      const t = Math.min(1, elapsed / baseMs);
      setProgress(t);
      report.current(pointAlongPath(path, cumulative, t * totalKm));
      if (t >= 1) {
        clearInterval(timer);
        setRunning(false);
        toast.success(order.status === "ACCEPTED" ? "Arrived at pickup" : "Arrived at drop-off", {
          description: order.status === "ACCEPTED" ? "Confirm the pickup to continue." : "Ask the recipient for the delivery code.",
        });
      }
    }, tickMs);
    return () => clearInterval(timer);
  }, [running, drive, order.status]);

  const toggle = () => {
    if (running) {
      setRunning(false);
      // Leave the rider where the drive stopped, but hand the position label back to normal mode.
      report.current(null);
      return;
    }
    if (!from) return;
    // Already standing on the stop: nothing to drive, just snap to it.
    if (haversineKm(from, target) < 0.03) {
      report.current(target);
      toast("You're already at the stop.");
      return;
    }
    setStart(from);
    setProgress(0);
    setRunning(true);
  };

  const km = route?.distanceKm ?? drive?.totalKm;
  const waiting = running && !drive;

  return (
    <div className={cn("rounded-[14px] border border-dashed px-4 py-3 transition-colors", running ? "border-accent-strong/60 bg-accent-soft/40" : "border-line-strong")}>
      <div className="flex flex-wrap items-center gap-3">
        <Car size={18} className={running ? "text-accent-text" : "text-muted"} />
        <p className="min-w-0 flex-1 text-[13px] text-muted">
          {waiting
            ? "Plotting the road route…"
            : running
              ? <>Driving to {order.status === "ACCEPTED" ? "pickup" : "drop-off"}. The customer and operations see you move live.</>
              : progress >= 1
                ? "Arrived. Advance the job, or start the next leg once the status changes."
                : <>Demo mode: drive to the next stop along the real road route{km ? ` (${formatKm(km)})` : ""}.</>}
        </p>
        <Segmented
          size="sm"
          value={speed}
          onChange={setSpeed}
          options={[
            { value: 1, label: "1×", title: "Real-ish pace" },
            { value: 2, label: "2×" },
            { value: 4, label: "4×", title: "Fast-forward for a demo" },
          ]}
        />
        <Button size="sm" variant={running ? "outline" : "secondary"} onClick={toggle} disabled={!from} loading={waiting || (isFetching && running)}>
          {running ? <Stop size={14} weight="fill" /> : <Play size={14} weight="fill" />} {running ? "Stop" : progress > 0 && progress < 1 ? "Resume" : "Simulate drive"}
        </Button>
      </div>
      {(running || progress > 0) && (
        <div className="mt-3 flex items-center gap-3">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
            <motion.span className="block h-full rounded-full bg-accent-strong" initial={false} animate={{ width: `${progress * 100}%` }} transition={{ ease: "linear", duration: 0.5 }} />
          </span>
          <span className="w-10 text-right font-mono text-[11.5px] text-muted tnum">{Math.round(progress * 100)}%</span>
        </div>
      )}
      {!from && <p className="mt-2 text-[11.5px] text-high">Set your location first (the picker on the requests screen) to run a simulated drive.</p>}
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{k}</p>
      <p className="mt-0.5 font-mono text-ink tnum">{v}</p>
    </div>
  );
}

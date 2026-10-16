import { ArrowUp, Check, X } from "@phosphor-icons/react/dist/ssr";
import { cn } from "@/lib/cn";
import type { LiveEvent } from "@/lib/client/types";
import { statusStep, type OrderStatus } from "@/lib/domain";
import { clock } from "@/lib/format";

type Stamps = {
  created: string;
  accepted: string | null;
  pickedUp: string | null;
  inTransit: string | null;
  delivered: string | null;
  cancelled: string | null;
};

const STEPS = [
  { key: "created", label: "Requested" },
  { key: "accepted", label: "Rider assigned" },
  { key: "pickedUp", label: "Picked up" },
  { key: "inTransit", label: "In transit" },
  { key: "delivered", label: "Delivered" },
] as const;

export function OrderTimeline({
  status,
  timestamps,
  events = [],
  riderName,
  className,
}: {
  status: OrderStatus;
  timestamps: Stamps;
  events?: Pick<LiveEvent, "type" | "data" | "at">[];
  riderName?: string | null;
  className?: string;
}) {
  const current = statusStep(status);
  const escalations = events.filter((e) => e.type === "order.escalated" || e.type === "order.priority");

  return (
    <ol className={cn("relative", className)}>
      {STEPS.map((s, i) => {
        const done = status !== "CANCELLED" ? i <= current : !!timestamps[s.key];
        const isCurrent = status !== "CANCELLED" && i === current && status !== "DELIVERED";
        const last = i === STEPS.length - 1;
        if (status === "CANCELLED" && !timestamps[s.key]) return null;
        return (
          <li key={s.key} className="relative flex gap-3.5 pb-5 last:pb-0">
            {!last && status !== "CANCELLED" && (
              <span className={cn("absolute top-6 bottom-0 left-[11px] w-0.5 rounded-full", i < current ? "bg-ink" : "bg-line")} />
            )}
            <span
              className={cn(
                "relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-colors",
                done ? (s.key === "delivered" ? "border-ok bg-ok text-on-ok" : "border-ink bg-ink text-bg") : "border-line-strong bg-surface",
              )}
            >
              {done && <Check size={12} weight="bold" />}
              {isCurrent && <span className="absolute -inset-1.5 animate-ping rounded-full border-2 border-accent" />}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className={cn("text-[13.5px]", done ? "font-medium text-ink" : "text-muted")}>
                {s.label}
                {s.key === "accepted" && riderName && done ? <span className="font-normal text-muted"> · {riderName}</span> : null}
              </p>
              {isCurrent && i < 4 && <p className="mt-0.5 text-xs text-accent-text">{["Waiting for a rider to accept", "Rider heading to pickup", "Parcel with the rider", "On the way to drop-off"][i]}</p>}
            </div>
            <span className="pt-0.5 font-mono text-xs text-muted tnum">{clock(timestamps[s.key])}</span>
          </li>
        );
      })}
      {status === "CANCELLED" && (
        <li className="relative flex gap-3.5">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-line-strong bg-surface-3 text-muted">
            <X size={12} weight="bold" />
          </span>
          <p className="flex-1 pt-0.5 text-[13.5px] font-medium text-ink">Cancelled</p>
          <span className="pt-0.5 font-mono text-xs text-muted">{clock(timestamps.cancelled)}</span>
        </li>
      )}
      {escalations.length > 0 && (
        <li className="mt-4 space-y-1.5 border-t border-line pt-3">
          {escalations.map((e, i) => (
            <p key={i} className="flex items-center gap-1.5 text-xs text-muted">
              <ArrowUp size={12} className="text-high" />
              Priority raised to {String((e.data as { priority?: string }).priority ?? "").toLowerCase()}
              {e.type === "order.escalated" ? " automatically after waiting" : " by operations"} · {clock(e.at)}
            </p>
          ))}
        </li>
      )}
    </ol>
  );
}

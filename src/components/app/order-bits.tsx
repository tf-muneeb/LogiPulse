import { ArrowUp, Lightning } from "@phosphor-icons/react/dist/ssr";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { PRIORITY_LABEL, STATUS_LABEL, statusStep, type OrderStatus, type Priority } from "@/lib/domain";

export function PriorityBadge({ priority, className, quiet }: { priority: Priority; className?: string; quiet?: boolean }) {
  if (priority === "NORMAL")
    return quiet ? null : (
      <Badge tone="neutral" className={className}>
        Normal
      </Badge>
    );
  return (
    <Badge tone={priority === "URGENT" ? "urgent" : "high"} className={cn("font-semibold", className)}>
      {priority === "URGENT" ? <Lightning size={11} weight="fill" /> : <ArrowUp size={11} weight="bold" />}
      {PRIORITY_LABEL[priority]}
    </Badge>
  );
}

const STATUS_TONE: Record<OrderStatus, "neutral" | "info" | "accent" | "ok" | "ink"> = {
  PENDING: "neutral",
  ACCEPTED: "info",
  PICKED_UP: "info",
  IN_TRANSIT: "accent",
  DELIVERED: "ok",
  CANCELLED: "neutral",
};

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  return (
    <Badge tone={STATUS_TONE[status]} className={cn(status === "CANCELLED" && "line-through decoration-faint", className)}>
      {status === "PENDING" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-muted" />}
      {STATUS_LABEL[status]}
    </Badge>
  );
}

/** Four-segment progress: assigned, picked up, in transit, delivered. */
export function StatusProgress({ status, className }: { status: OrderStatus; className?: string }) {
  const step = statusStep(status);
  return (
    <div className={cn("flex gap-1", className)} aria-label={`Progress: ${STATUS_LABEL[status]}`}>
      {[1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={cn(
            "h-1 flex-1 rounded-full transition-colors duration-500",
            status === "CANCELLED" ? "bg-surface-3" : i <= step ? (step === 4 ? "bg-ok" : "bg-ink") : i === step + 1 ? "bg-line-strong" : "bg-surface-3",
          )}
        />
      ))}
    </div>
  );
}

export function priorityRowClass(p: Priority) {
  return p === "URGENT" ? "bg-urgent-soft/60 shadow-[inset_3px_0_0_var(--urgent)]" : p === "HIGH" ? "bg-high-soft/50 shadow-[inset_3px_0_0_var(--high)]" : "";
}

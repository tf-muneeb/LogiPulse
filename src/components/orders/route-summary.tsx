import { cn } from "@/lib/cn";

/** Pickup → drop-off, drawn as a vertical connector (reads well at every width). */
export function RouteSummary({
  pickup,
  drop,
  className,
  compact,
  pickupMeta,
  dropMeta,
}: {
  pickup: string;
  drop: string;
  className?: string;
  compact?: boolean;
  pickupMeta?: React.ReactNode;
  dropMeta?: React.ReactNode;
}) {
  const short = (s: string) => (compact ? s.split(",").slice(0, 2).join(",") : s);
  return (
    <div className={cn("grid grid-cols-[14px_minmax(0,1fr)] gap-x-3", className)}>
      <div className="flex flex-col items-center pt-[5px]">
        <span className="h-2.5 w-2.5 rounded-full border-[2.5px] border-ink bg-surface" />
        <span className="my-1 w-px flex-1 bg-line-strong" />
        <span className="h-2.5 w-2.5 rounded-[3px] bg-ink" />
      </div>
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="min-w-0">
          <p className={cn("truncate text-ink", compact ? "text-[13.5px]" : "text-sm font-medium")}>{short(pickup)}</p>
          {pickupMeta && <p className="mt-0.5 text-xs text-muted">{pickupMeta}</p>}
        </div>
        <div className="min-w-0">
          <p className={cn("truncate text-ink", compact ? "text-[13.5px]" : "text-sm font-medium")}>{short(drop)}</p>
          {dropMeta && <p className="mt-0.5 text-xs text-muted">{dropMeta}</p>}
        </div>
      </div>
    </div>
  );
}

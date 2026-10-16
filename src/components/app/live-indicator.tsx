"use client";

import { cn } from "@/lib/cn";
import { useLive } from "@/lib/client/live";
import { Tooltip } from "@/components/ui/tooltip";

export function LiveIndicator({ className, withLabel = true }: { className?: string; withLabel?: boolean }) {
  const { state } = useLive();
  const label = state === "live" ? "Live" : state === "connecting" ? "Connecting" : "Reconnecting";
  return (
    <Tooltip content={state === "live" ? "Connected to the live event stream. Changes appear instantly." : "Live stream interrupted. Retrying, data still refreshes in the background."}>
      <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium text-muted", className)}>
        <span className="relative inline-flex h-2 w-2">
          {state === "live" && <span className="absolute inset-0 animate-ping rounded-full bg-ok opacity-60" />}
          <span className={cn("relative h-2 w-2 rounded-full", state === "live" ? "bg-ok" : state === "connecting" ? "bg-faint" : "bg-high")} />
        </span>
        {withLabel && label}
      </span>
    </Tooltip>
  );
}

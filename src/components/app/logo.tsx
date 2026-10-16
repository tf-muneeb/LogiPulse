import { Pulse } from "@phosphor-icons/react/dist/ssr";
import { cn } from "@/lib/cn";

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="grid h-7 w-7 place-items-center rounded-[8px] bg-accent text-accent-ink shadow-sm">
        <Pulse size={17} weight="bold" />
      </span>
      {!compact && <span className="text-[15px] font-semibold tracking-tight text-ink">LogiPulse</span>}
    </span>
  );
}

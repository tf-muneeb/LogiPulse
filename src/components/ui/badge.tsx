import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "accent" | "urgent" | "high" | "ok" | "info" | "ink";

const tones: Record<Tone, string> = {
  neutral: "bg-surface-3 text-ink-2 border-line",
  accent: "bg-accent-soft text-accent-text border-transparent",
  urgent: "bg-urgent-soft text-urgent border-urgent-line",
  high: "bg-high-soft text-high border-high-line",
  ok: "bg-ok-soft text-ok border-transparent",
  info: "bg-info-soft text-info border-transparent",
  ink: "bg-ink text-bg border-transparent",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-[11.5px] font-medium leading-none",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

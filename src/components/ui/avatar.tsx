import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { hueFrom, initials } from "@/lib/format";

export function Avatar({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("avatar inline-grid shrink-0 place-items-center rounded-full font-semibold tracking-tight", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36), "--avatar-h": hueFrom(name) } as CSSProperties}
    >
      {initials(name)}
    </span>
  );
}

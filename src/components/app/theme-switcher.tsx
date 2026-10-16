"use client";

import { Desktop, Moon, Sun, type Icon } from "@phosphor-icons/react";
import { cn } from "@/lib/cn";
import type { ThemeMode } from "@/lib/theme";
import { useTheme } from "./theme";

export const THEME_OPTIONS: { value: ThemeMode; label: string; icon: Icon }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Desktop },
];

/** Compact Light / Dark / System control for screens without the account menu (sign-in, public tracking). */
export function ThemeSwitcher({ className }: { className?: string }) {
  const { mode, setMode } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className={cn("inline-flex rounded-[10px] border border-line bg-surface-2 p-0.5", className)}>
      {THEME_OPTIONS.map((o) => {
        const active = mode === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${o.label} theme`}
            title={`${o.label} theme`}
            onClick={() => setMode(o.value)}
            className={cn(
              "grid h-7 w-7 place-items-center rounded-[8px] border transition-colors",
              active ? "border-line bg-surface text-ink shadow-sm" : "border-transparent text-muted hover:text-ink",
            )}
          >
            <o.icon size={14} weight={active ? "fill" : "regular"} />
          </button>
        );
      })}
    </div>
  );
}

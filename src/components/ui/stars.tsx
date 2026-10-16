"use client";

import { Star } from "@phosphor-icons/react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { MAX_STARS, STAR_LABEL } from "@/lib/domain";

/** Read-only star row. Half-filled stars are rounded to the nearest whole for legibility. */
export function Stars({ value, size = 13, className }: { value: number; size?: number; className?: string }) {
  const filled = Math.round(value);
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-label={`${value.toFixed(1)} out of ${MAX_STARS}`}>
      {Array.from({ length: MAX_STARS }, (_, i) => (
        <Star key={i} size={size} weight="fill" className={i < filled ? "text-high" : "text-surface-3"} />
      ))}
    </span>
  );
}

/**
 * Keyboard-accessible star picker: a radio group, so arrow keys work and a screen reader
 * announces "4 stars, Good" rather than "button".
 */
export function StarPicker({
  value,
  onChange,
  disabled,
  size = 30,
  name = "stars",
}: {
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  size?: number;
  name?: string;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex flex-col items-center gap-2">
      <div role="radiogroup" aria-label="Rating" className="flex items-center gap-1.5" onMouseLeave={() => setHover(0)}>
        {Array.from({ length: MAX_STARS }, (_, i) => {
          const n = i + 1;
          return (
            <label key={n} className={cn("cursor-pointer rounded-md p-0.5 transition-transform", !disabled && "hover:scale-110", disabled && "cursor-not-allowed")}>
              <input
                type="radio"
                name={name}
                value={n}
                checked={value === n}
                disabled={disabled}
                onChange={() => onChange(n)}
                onFocus={() => setHover(n)}
                onBlur={() => setHover(0)}
                className="peer sr-only"
                aria-label={`${n} ${n === 1 ? "star" : "stars"}, ${STAR_LABEL[n]}`}
              />
              <Star
                size={size}
                weight={n <= shown ? "fill" : "regular"}
                onMouseEnter={() => !disabled && setHover(n)}
                className={cn("transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink", n <= shown ? "text-high" : "text-line-strong")}
              />
            </label>
          );
        })}
      </div>
      <p className={cn("text-[12.5px] transition-opacity", shown ? "text-ink-2" : "text-faint")}>{shown ? STAR_LABEL[shown] : "Tap a star"}</p>
    </div>
  );
}

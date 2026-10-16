"use client";

import { ArrowsDownUp } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { cn } from "@/lib/cn";
import { PRICING, PRIORITY_LABEL, quoteFare, type PackageSize, type Priority } from "@/lib/domain";
import { pkr } from "@/lib/format";
import { AREAS, estimateMinutes, formatKm, haversineKm, ROAD_FACTOR } from "@/lib/geo";

const SIZE_LABEL: Record<PackageSize, string> = { S: "Small", M: "Medium", L: "Large" };

/**
 * Same pricing function the server charges with (lib/domain), without live surge.
 * The booking screen shows the exact fare, surge included, before anything is confirmed.
 */
export function FareEstimator() {
  const id = useId();
  const [from, setFrom] = useState("Saddar");
  const [to, setTo] = useState("Clifton Block 5");
  const [size, setSize] = useState<PackageSize>("S");
  const [priority, setPriority] = useState<Priority>("NORMAL");

  const a = AREAS.find((x) => x.name === from)!;
  const b = AREAS.find((x) => x.name === to)!;
  const km = haversineKm(a, b);
  const same = from === to;
  const fare = quoteFare({ distanceKm: km, size, priority, surge: 1 });
  const breakdown = [
    `Rs ${PRICING.base} base + Rs ${PRICING.perKm} per road km`,
    PRICING.size[size] ? ` + Rs ${PRICING.size[size]} for a ${SIZE_LABEL[size].toLowerCase()} parcel` : "",
    PRICING.priority[priority] !== 1 ? `, ×${PRICING.priority[priority]} for ${PRIORITY_LABEL[priority].toLowerCase()} priority` : "",
  ].join("");
  const select = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm text-ink shadow-sm outline-none hover:border-line-strong focus:shadow-[var(--ring)]";

  return (
    <div className="panel p-5 sm:p-6">
      <h3 className="text-[15px] font-semibold text-ink">Estimate a fare</h3>
      <p className="mt-1 text-[13px] text-muted">Pick two Karachi areas. This uses the exact pricing the app charges with.</p>
      <div className="mt-5 grid gap-3">
        <div className="grid gap-1.5">
          <span className="flex items-center justify-between">
            <label htmlFor={`${id}-from`} className="text-[13px] font-medium text-ink-2">
              Pickup
            </label>
            <button
              type="button"
              onClick={() => (setFrom(to), setTo(from))}
              className="inline-flex items-center gap-1 rounded-[8px] px-1.5 py-0.5 text-[12.5px] font-medium text-muted hover:bg-surface-3 hover:text-ink"
            >
              <ArrowsDownUp size={13} aria-hidden /> Swap
            </button>
          </span>
          <select id={`${id}-from`} value={from} onChange={(e) => setFrom(e.target.value)} className={select}>
            {AREAS.map((x) => (
              <option key={x.name}>{x.name}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-to`} className="text-[13px] font-medium text-ink-2">
            Drop-off
          </label>
          <select id={`${id}-to`} value={to} onChange={(e) => setTo(e.target.value)} className={select}>
            {AREAS.map((x) => (
              <option key={x.name}>{x.name}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <span className="text-[13px] font-medium text-ink-2" aria-hidden>
            Package
          </span>
          <Choice
            label="Package size"
            className="w-full"
            value={size}
            onChange={setSize}
            options={(["S", "M", "L"] as const).map((v) => ({ value: v, label: SIZE_LABEL[v] }))}
          />
        </div>
        <div className="grid gap-1.5">
          <span className="text-[13px] font-medium text-ink-2" aria-hidden>
            Priority
          </span>
          <Choice
            label="Delivery priority"
            className="w-full"
            value={priority}
            onChange={setPriority}
            options={(["NORMAL", "HIGH", "URGENT"] as const).map((v) => ({ value: v, label: PRIORITY_LABEL[v] }))}
          />
        </div>
      </div>
      <div className="mt-5 rounded-[12px] bg-surface-2 p-4" aria-live="polite">
        {same ? (
          <p className="text-sm text-muted">Pick two different areas.</p>
        ) : (
          <>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs text-muted">Estimated fare</p>
                <p className="mt-0.5 font-mono text-[30px] leading-none font-medium tracking-tight text-ink tnum">{pkr(fare)}</p>
              </div>
              <p className="text-right text-xs text-muted">
                ~{formatKm(km * ROAD_FACTOR)} by road
                <br />~{estimateMinutes(km)} min drive
              </p>
            </div>
            <p className="mt-3 border-t border-line pt-3 text-[11.5px] leading-relaxed text-muted">
              {breakdown}. Rounded to Rs 10, minimum Rs {PRICING.minFare}. At peak hours a surge of up to ×1.8 may apply; you always see it before you book.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Same look as the app's <Segmented>, minus its spring animation: that would pull the whole
 * animation library onto the landing page for one sliding pill.
 */
function Choice<T extends string>({ label, value, onChange, options, className }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-[10px] border border-line bg-surface-2 p-0.5", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-8 flex-1 rounded-[8px] border px-3 text-[13px] font-medium whitespace-nowrap transition-colors",
              active ? "border-line bg-surface text-ink shadow-sm" : "border-transparent text-muted hover:text-ink-2",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

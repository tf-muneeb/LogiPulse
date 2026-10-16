"use client";

import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useState } from "react";
import { cn } from "@/lib/cn";

export type Step = { title: string; body: string };

/** "How it works" strip: four steps, one highlighted; arrows walk through them (no autoplay). */
export function StepBand({ steps }: { steps: Step[] }) {
  const [active, setActive] = useState(0);
  const go = (d: number) => setActive((a) => (a + d + steps.length) % steps.length);
  return (
    <div className="bg-accent text-accent-ink">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-4 py-6 sm:px-6 lg:flex-row lg:items-stretch">
        <ol className="grid flex-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-current={active === i ? "step" : undefined}
                className={cn(
                  "h-full w-full rounded-[16px] p-4 text-left transition-colors",
                  active === i ? "bg-surface text-ink shadow-md" : "hover:bg-accent-ink/10",
                )}
              >
                <span className={cn("block text-[15px] font-bold", active === i ? "text-ink" : "text-accent-ink")}>Step {i + 1}</span>
                <span className={cn("mt-1 block text-[14px] font-semibold", active === i ? "text-ink" : "text-accent-ink")}>{s.title}</span>
                <span className={cn("mt-1 block text-[13px] leading-relaxed", active === i ? "text-ink-2" : "text-accent-ink/80")}>{s.body}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="flex items-center justify-end gap-2 lg:flex-col lg:justify-center">
          <button type="button" onClick={() => go(-1)} aria-label="Previous step" className="grid h-11 w-11 place-items-center rounded-full border-2 border-accent-ink/60 hover:bg-accent-ink/10">
            <CaretLeft size={18} weight="bold" />
          </button>
          <button type="button" onClick={() => go(1)} aria-label="Next step" className="grid h-11 w-11 place-items-center rounded-full border-2 border-accent-ink/60 hover:bg-accent-ink/10">
            <CaretRight size={18} weight="bold" />
          </button>
        </div>
      </div>
    </div>
  );
}

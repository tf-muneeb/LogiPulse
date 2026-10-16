"use client";

import { CloudRain, ForkKnife, Lightning, Moon, SlidersHorizontal } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { api, errorMessage } from "@/lib/client/api";
import { PRIORITY_LABEL, type Priority } from "@/lib/domain";
import { AREAS } from "@/lib/geo";

type Mix = Record<Priority, number>;

const PRESETS: { id: string; label: string; hint: string; icon: ReactNode; count: number; mix: Mix; area?: string }[] = [
  { id: "lunch", label: "Lunch rush", hint: "Offices order food and documents", icon: <ForkKnife size={16} />, count: 24, mix: { NORMAL: 60, HIGH: 30, URGENT: 10 }, area: "II Chundrigar Road" },
  { id: "rain", label: "Monsoon evening", hint: "Everyone wants it now", icon: <CloudRain size={16} />, count: 36, mix: { NORMAL: 30, HIGH: 35, URGENT: 35 } },
  { id: "eid", label: "Chand raat", hint: "Gifts across the city", icon: <Moon size={16} />, count: 50, mix: { NORMAL: 45, HIGH: 40, URGENT: 15 }, area: "Tariq Road" },
  { id: "custom", label: "Custom", hint: "Set your own mix", icon: <SlidersHorizontal size={16} />, count: 20, mix: { NORMAL: 50, HIGH: 30, URGENT: 20 } },
];

const BAR: Record<Priority, string> = { URGENT: "bg-urgent", HIGH: "bg-high", NORMAL: "bg-ink" };

/**
 * Day 2 demo tool: fires a burst of real orders through the normal booking path,
 * so judges can watch counters, escalation, surge and rider boards react live.
 */
export function PeakSimulator({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [preset, setPreset] = useState("lunch");
  const [count, setCount] = useState(24);
  const [mix, setMix] = useState<Mix>(PRESETS[0].mix);
  const [area, setArea] = useState<string>(PRESETS[0].area ?? "");
  const [busy, setBusy] = useState(false);

  const total = mix.NORMAL + mix.HIGH + mix.URGENT || 1;
  const pick = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!;
    setPreset(id);
    setCount(p.count);
    setMix(p.mix);
    setArea(p.area ?? "");
  };

  const run = async () => {
    setBusy(true);
    try {
      const r = await api<{ created: number }>("/api/admin/simulate", { method: "POST", json: { count, mix, area: area || undefined } });
      toast.success(`${r.created} new requests just landed`, { description: "Watch the priority counters and rider boards react." });
      void qc.invalidateQueries();
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Peak hour simulator" description="Send a burst of real requests through the booking pipeline." className="sm:max-w-[540px]">
        <div className="space-y-6 px-5 py-5">
          <div className="grid grid-cols-2 gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => pick(p.id)}
                className={cn(
                  "flex items-start gap-2.5 rounded-[10px] border p-3 text-left transition-colors",
                  preset === p.id ? "border-ink bg-surface-2 ring-1 ring-ink" : "border-line hover:border-line-strong",
                )}
              >
                <span className={cn("mt-0.5", preset === p.id ? "text-ink" : "text-muted")}>{p.icon}</span>
                <span>
                  <span className="block text-[13px] font-medium text-ink">{p.label}</span>
                  <span className="block text-[11.5px] text-muted">{p.hint}</span>
                </span>
              </button>
            ))}
          </div>

          <label className="block">
            <span className="flex items-center justify-between text-[13px]">
              <span className="font-medium text-ink">Requests</span>
              <span className="font-mono text-ink tnum">{count}</span>
            </span>
            <input type="range" min={5} max={60} value={count} onChange={(e) => (setCount(Number(e.target.value)), setPreset("custom"))} className="range mt-3 w-full" />
          </label>

          <div>
            <p className="text-[13px] font-medium text-ink">Priority mix</p>
            <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-surface-3">
              {(["URGENT", "HIGH", "NORMAL"] as Priority[]).map((p) => (
                <span key={p} className={cn("h-full transition-[width] duration-300", BAR[p])} style={{ width: `${(mix[p] / total) * 100}%` }} />
              ))}
            </div>
            <div className="mt-4 space-y-3">
              {(["URGENT", "HIGH", "NORMAL"] as Priority[]).map((p) => (
                <label key={p} className="flex items-center gap-3">
                  <span className="flex w-20 items-center gap-2 text-[12.5px] text-ink-2">
                    <span className={cn("h-2 w-2 rounded-full", BAR[p])} />
                    {PRIORITY_LABEL[p]}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={mix[p]}
                    onChange={(e) => (setMix((m) => ({ ...m, [p]: Number(e.target.value) })), setPreset("custom"))}
                    className="range flex-1"
                  />
                  <span className="w-20 text-right font-mono text-[12px] text-muted tnum">
                    ~{Math.round((mix[p] / total) * count)} orders
                  </span>
                </label>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="text-[13px] font-medium text-ink">Hotspot</span>
            <select
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="mt-2 h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm text-ink outline-none focus:shadow-[var(--ring)]"
            >
              <option value="">Spread across the city</option>
              {AREAS.map((a) => (
                <option key={a.name} value={a.name}>
                  Concentrated around {a.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-line bg-surface px-5 py-4">
          <p className="text-xs text-muted">Orders are real and go to every rider nearby.</p>
          <Button variant="accent" onClick={run} loading={busy}>
            <Lightning size={15} weight="fill" /> Send {count} requests
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

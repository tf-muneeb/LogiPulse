"use client";

import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { useMemo, type ReactNode } from "react";
import { Logo } from "@/components/app/logo";
import { ThemeSwitcher } from "@/components/app/theme-switcher";
import { LiveMap, type MapMarker } from "@/components/map/live-map";
import { cn } from "@/lib/cn";
import { api } from "@/lib/client/api";
import { AREAS, haversineKm } from "@/lib/geo";

type Pulse = {
  onlineRiders: number;
  openOrders: number;
  deliveredToday: number;
  avgDeliveryMin: number;
  riders: { lat: number; lng: number }[];
  pickups: { lat: number; lng: number; priority: "NORMAL" | "HIGH" | "URGENT" }[];
};

/** Split layout used by sign-in and sign-up: live city network on the left, form on the right. */
export function AuthFrame({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const { data } = useQuery({
    queryKey: ["pulse"],
    queryFn: () => api<Pulse>("/api/public/pulse"),
    refetchInterval: 20_000,
  });

  /**
   * Same composition as the operations city view: demand halos underneath, unlabelled
   * priority pins on top, riders as dots. No text labels, so the map reads as a texture
   * behind the copy instead of competing with it.
   */
  const markers = useMemo<MapMarker[]>(() => {
    const pickups = data?.pickups ?? [];
    const zones = new Map<string, { name: string; lat: number; lng: number; n: number; urgent: number }>();
    for (const p of pickups) {
      let best = AREAS[0];
      let bestD = Infinity;
      for (const a of AREAS) {
        const d = haversineKm(a, p);
        if (d < bestD) {
          bestD = d;
          best = a;
        }
      }
      const z = zones.get(best.name) ?? { ...best, n: 0, urgent: 0 };
      z.n += 1;
      if (p.priority === "URGENT") z.urgent += 1;
      zones.set(best.name, z);
    }
    const zoneMax = Math.max(1, ...[...zones.values()].map((z) => z.n));
    return [
      ...[...zones.values()].map((z) => ({
        id: `z-${z.name}`,
        kind: "zone" as const,
        lat: z.lat,
        lng: z.lng,
        size: 36 + (z.n / zoneMax) * 70,
        priority: z.urgent / z.n > 0.35 ? ("URGENT" as const) : undefined,
      })),
      ...pickups.map((p, i) => ({ id: `p${i}`, kind: "order" as const, lat: p.lat, lng: p.lng, priority: p.priority })),
      ...(data?.riders ?? []).map((r, i) => ({ id: `r${i}`, kind: "rider" as const, lat: r.lat, lng: r.lng, dim: true })),
    ];
  }, [data]);

  const stats = [
    { label: "Riders online", value: data?.onlineRiders },
    { label: "Open requests", value: data?.openOrders },
    { label: "Delivered, 24 h", value: data?.deliveredToday },
    { label: "Avg delivery", value: data ? `${data.avgDeliveryMin} min` : undefined },
  ];

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(460px,0.9fr)]">
      <section className="relative hidden overflow-hidden border-r border-line lg:block">
        <LiveMap markers={markers} className="absolute inset-0" interactive={false} padding={{ top: 120, right: 72, bottom: 330, left: 72 }} fitKey="city" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-bg from-22% via-bg/55 via-52% to-bg/0" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-bg/80 to-transparent" />
        <div className="relative flex h-full flex-col justify-between p-10 xl:p-12">
          <div className="flex items-start justify-between gap-4">
            <Logo />
            <div className="rounded-[10px] border border-line bg-surface/90 px-3 py-2 text-[11.5px] shadow-md backdrop-blur">
              <p className="mb-1.5 flex items-center gap-1.5 font-medium text-ink">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inset-0 animate-ping rounded-full bg-ok" />
                  <span className="relative h-1.5 w-1.5 rounded-full bg-ok" />
                </span>
                Live city view
              </p>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-ink-2">
                <Legend className="border-urgent">Urgent</Legend>
                <Legend className="border-high">High</Legend>
                <Legend className="border-ink">Normal</Legend>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full border-2 border-surface bg-ink" /> Rider
                </span>
              </div>
            </div>
          </div>
          <div className="max-w-[560px]">
            <motion.h1
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="text-[44px] leading-[1.04] font-semibold tracking-[-0.035em] text-ink xl:text-[52px]"
            >
              Courier operations, live across Karachi.
            </motion.h1>
            <motion.p
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-ink-2"
            >
              Customers request a pickup, the nearest rider accepts, and operations watch every order move in real time.
            </motion.p>
            <dl className="mt-8 grid grid-cols-4 gap-px overflow-hidden rounded-[14px] border border-line bg-line shadow-md">
              {stats.map((s) => (
                <div key={s.label} className="bg-surface/90 px-4 py-3.5 backdrop-blur">
                  <dt className="text-[11.5px] text-muted">{s.label}</dt>
                  <dd className="mt-1 font-mono text-xl font-medium tracking-tight text-ink tnum">
                    {s.value ?? <span className="skeleton inline-block h-5 w-10 align-middle" />}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section className="flex min-h-dvh flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Logo className="lg:invisible" />
          <ThemeSwitcher />
        </div>
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">{children}</div>
        <p className="text-center text-xs text-faint">SENTEC · The Engineer&apos;s Code 2026 · The Web Forces</p>
      </section>
    </div>
  );
}

function Legend({ className, children }: { className: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("h-2.5 w-2.5 rounded-full border-2 bg-surface", className)} />
      {children}
    </span>
  );
}

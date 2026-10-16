"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";

type Pulse = { onlineRiders: number; openOrders: number; deliveredToday: number; avgDeliveryMin: number };

/** Real numbers from the running network (public, no personal data), refreshed every 20 s. Hidden if unavailable. */
export function LiveNumbers() {
  const { data, isError } = useQuery({
    queryKey: ["pulse"],
    queryFn: () => api<Pulse>("/api/public/pulse"),
    refetchInterval: 20_000,
  });
  if (isError) return null;
  const stats = [
    { label: "Riders online now", value: data?.onlineRiders },
    { label: "Open requests", value: data?.openOrders },
    { label: "Delivered in 24 h", value: data?.deliveredToday },
    { label: "Average delivery", value: data ? `${data.avgDeliveryMin} min` : undefined },
  ];
  return (
    <div className="rounded-[20px] border border-line bg-surface p-5 shadow-sm">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
        <span className="relative inline-flex h-2 w-2">
          <span className="absolute inset-0 animate-ping rounded-full bg-ok opacity-60" />
          <span className="relative h-2 w-2 rounded-full bg-ok" />
        </span>
        Live on the network right now
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4" aria-live="polite" aria-busy={!data}>
        {stats.map((s) => (
          <div key={s.label}>
            <dt className="text-[12.5px] text-muted">{s.label}</dt>
            <dd className="mt-0.5 text-[26px] leading-tight font-extrabold tracking-tight text-ink tnum">
              {s.value ?? <span className="skeleton inline-block h-7 w-14 align-middle" />}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

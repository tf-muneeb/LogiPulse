"use client";

import { Star } from "@phosphor-icons/react";
import { PageHeader } from "@/components/app/shell";
import { Skeleton } from "@/components/ui/skeleton";
import { useEarnings, useMe, useMyOrders } from "@/lib/client/hooks";
import { MAX_STARS, RIDER_SHARE, riderEarning } from "@/lib/domain";
import { dayClock, pkr, timeAgo } from "@/lib/format";
import { formatKm } from "@/lib/geo";

export function Earnings() {
  const { data } = useEarnings();
  const e = data?.earnings;
  const ratings = data?.ratings;
  const { data: me } = useMe();
  const { data: jobs } = useMyOrders();
  const delivered = (jobs ?? []).filter((j) => j.status === "DELIVERED");
  const tiles = [
    { k: "Earned today", v: e ? pkr(e.today) : null, sub: e ? `${e.todayCount} deliveries` : "" },
    { k: "All time", v: e ? pkr(e.total) : null, sub: e ? `${e.totalCount} on LogiPulse` : "" },
    {
      k: "Rating",
      v: me?.rider ? me.rider.rating.toFixed(1) : null,
      sub: ratings ? (ratings.count ? `${ratings.count} customer ${ratings.count === 1 ? "rating" : "ratings"}` : "No ratings yet") : "",
    },
  ];
  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader title="Earnings" description={`You keep ${RIDER_SHARE * 100}% of every fare. Paid out daily.`} />
      <div className="mt-6 grid gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.k} className="bg-surface p-5">
            <p className="text-xs text-muted">{t.k}</p>
            <p className="mt-1.5 font-mono text-[26px] font-medium tracking-tight text-ink tnum">{t.v ?? <Skeleton inline className="h-7 w-28" />}</p>
            <p className="mt-1 text-xs text-muted">{t.sub}</p>
          </div>
        ))}
      </div>
      {ratings && ratings.count > 0 && (
        <section className="panel mt-6 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-ink">What customers say</h2>
            <span className="flex items-center gap-1.5 text-[13px] text-muted">
              <Star size={14} weight="fill" className="text-high" />
              <span className="font-mono text-ink tnum">{ratings.rating.toFixed(2)}</span> from {ratings.count}
            </span>
          </div>
          <div className="mt-4 space-y-1.5">
            {[5, 4, 3, 2, 1].map((n) => {
              const count = ratings.breakdown[String(n)] ?? 0;
              return (
                <div key={n} className="flex items-center gap-2.5 text-[12px]">
                  <span className="w-3 text-right font-mono text-muted tnum">{n}</span>
                  <Star size={11} weight="fill" className="text-high" />
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                    <span className="block h-full rounded-full bg-ink" style={{ width: `${(count / Math.max(1, ratings.count)) * 100}%` }} />
                  </span>
                  <span className="w-6 text-right font-mono text-muted tnum">{count}</span>
                </div>
              );
            })}
          </div>
          {ratings.recent.some((r) => r.comment) && (
            <ul className="mt-5 space-y-3 border-t border-line pt-4">
              {ratings.recent
                .filter((r) => r.comment)
                .slice(0, 4)
                .map((r) => (
                  <li key={r.orderId} className="text-[13px]">
                    <span className="flex items-center gap-1">
                      {Array.from({ length: MAX_STARS }, (_, i) => (
                        <Star key={i} size={11} weight="fill" className={i < r.stars ? "text-high" : "text-surface-3"} />
                      ))}
                      <span className="ml-1 text-[11.5px] text-faint">{timeAgo(r.at)}</span>
                    </span>
                    <p className="mt-1 text-ink-2">“{r.comment}”</p>
                  </li>
                ))}
            </ul>
          )}
        </section>
      )}

      <h2 className="mt-9 text-[15px] font-semibold text-ink">Completed deliveries</h2>
      <div className="panel mt-3 divide-y divide-line overflow-hidden">
        {delivered.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">Your completed deliveries will be listed here.</p>
        ) : (
          delivered.map((o) => (
            <div key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-[13.5px] text-ink">
                  {o.pickup.address.split(",")[0]} <span className="text-faint">to</span> {o.drop.address.split(",")[0]}
                </p>
                <p className="text-xs text-muted">
                  <span className="font-mono">{o.code}</span> · {formatKm(o.distanceKm)} · {o.timestamps.delivered ? dayClock(o.timestamps.delivered) : ""}
                </p>
              </div>
              <p className="font-mono text-[14px] text-ink tnum">+{pkr(riderEarning(o.fare))}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

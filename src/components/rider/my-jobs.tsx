"use client";

import { ArrowRight, Motorcycle } from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PriorityBadge, StatusBadge, StatusProgress } from "@/components/app/order-bits";
import { PageHeader } from "@/components/app/shell";
import { RouteSummary } from "@/components/orders/route-summary";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { useMyOrders, useUnread } from "@/lib/client/hooks";
import { ACTIVE_STATUSES, MAX_ACTIVE_JOBS_PER_RIDER, riderEarning } from "@/lib/domain";
import { dayClock, pkr } from "@/lib/format";
import { formatKm } from "@/lib/geo";

export function MyJobs() {
  const { data, isLoading } = useMyOrders();
  const { data: unread } = useUnread();
  const [tab, setTab] = useState<"active" | "done">("active");
  const { active, done } = useMemo(() => {
    const list = data ?? [];
    return { active: list.filter((o) => ACTIVE_STATUSES.includes(o.status)), done: list.filter((o) => !ACTIVE_STATUSES.includes(o.status)) };
  }, [data]);
  const list = tab === "active" ? active : done;

  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="My jobs"
        description={`You can carry up to ${MAX_ACTIVE_JOBS_PER_RIDER} deliveries at once.`}
        actions={
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "active", label: <>Active <span className="font-mono text-[11px] text-faint">{active.length}</span></> },
              { value: "done", label: <>Completed <span className="font-mono text-[11px] text-faint">{done.length}</span></> },
            ]}
          />
        }
      />
      <div className="mt-6 space-y-3">
        {isLoading ? (
          [0, 1].map((i) => <Skeleton key={i} className="h-32 rounded-[14px]" />)
        ) : list.length === 0 ? (
          <div className="panel">
            <EmptyState
              icon={<Motorcycle size={22} />}
              title={tab === "active" ? "No active jobs" : "No completed jobs yet"}
              body={tab === "active" ? "Accept a nearby request and it will show up here." : "Delivered jobs and your earnings appear here."}
              action={tab === "active" ? <Link href="/rider"><Button variant="primary">Find requests</Button></Link> : undefined}
            />
          </div>
        ) : (
          list.map((o) => (
            <Link key={o.id} href={`/rider/jobs/${o.id}`} className={cn("panel group grid gap-4 p-4 transition-all hover:border-line-strong hover:shadow-md sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-5", o.priority === "URGENT" && ACTIVE_STATUSES.includes(o.status) && "shadow-[inset_3px_0_0_var(--urgent)]")}>
              <div className="min-w-0">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[12.5px] text-muted">{o.code}</span>
                  <PriorityBadge priority={o.priority} quiet />
                  <StatusBadge status={o.status} />
                  {(unread?.[o.id] ?? 0) > 0 && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-ink">{unread![o.id]} new</span>}
                </div>
                <RouteSummary pickup={o.pickup.address} drop={o.drop.address} compact />
                {ACTIVE_STATUSES.includes(o.status) && <StatusProgress status={o.status} className="mt-4 max-w-sm" />}
              </div>
              <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                <div className="sm:text-right">
                  <p className="font-mono text-[15px] text-ink tnum">{pkr(riderEarning(o.fare))}</p>
                  <p className="text-xs text-muted">
                    {formatKm(o.distanceKm)} · {dayClock(o.timestamps.updated)}
                  </p>
                </div>
                <ArrowRight size={16} className="text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}

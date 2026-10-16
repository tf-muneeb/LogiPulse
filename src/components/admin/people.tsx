"use client";

import { IdentificationCard, MagnifyingGlass, Motorcycle, Star, Users } from "@phosphor-icons/react";
import { useMemo, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/app/shell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { api } from "@/lib/client/api";
import { useAction, useCustomers, useRiders } from "@/lib/client/hooks";
import type { CustomerRow, RiderRow } from "@/lib/client/types";
import { pkr, timeAgo } from "@/lib/format";
import { Num } from "./bits";
import { VerificationBadge, VerificationDrawer } from "./verification-drawer";

function useSuspend() {
  return useAction(
    (v: { id: string; status: "active" | "suspended" }) => api(`/api/admin/users/${v.id}`, { method: "PATCH", json: { status: v.status } }),
    { success: (_, v) => (v.status === "suspended" ? "Account suspended. They can't sign in or take jobs." : "Account reactivated") },
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block flex-1 sm:max-w-[320px]">
      <MagnifyingGlass size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-[10px] border border-line bg-surface pr-3 pl-9 text-sm text-ink shadow-sm outline-none placeholder:text-faint focus:shadow-[var(--ring)]"
      />
    </label>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="bg-surface px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <Num value={value} className={cn("mt-0.5 block font-mono text-xl font-medium tracking-tight text-ink", tone)} />
    </div>
  );
}

function TableShell({ loading, empty, children }: { loading: boolean; empty: ReactNode | null; children: ReactNode }) {
  return (
    <div className="panel mt-4 overflow-hidden">
      {loading ? (
        <div className="divide-y divide-line">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <Skeleton className="h-8 w-8 rounded-full" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="ml-auto h-4 w-20" />
            </div>
          ))}
        </div>
      ) : (
        (empty ?? children)
      )}
    </div>
  );
}

const match = (q: string, ...fields: (string | null | undefined)[]) => {
  const s = q.trim().toLowerCase();
  return !s || fields.some((f) => f?.toLowerCase().includes(s));
};

/* ------------------------------------------------------------------------- */

type RiderFilter = "all" | "review" | "online" | "busy" | "offline" | "suspended";

export function RidersBoard() {
  const { data, isLoading } = useRiders();
  const [q, setQ] = useState("");
  const [f, setF] = useState<RiderFilter>("all");
  const [reviewing, setReviewing] = useState<string | null>(null);
  const suspend = useSuspend();

  const stats = useMemo(() => {
    const list = data ?? [];
    return {
      total: list.length,
      online: list.filter((r) => r.isOnline).length,
      busy: list.filter((r) => r.activeJobs > 0).length,
      review: list.filter((r) => r.verificationStatus === "pending").length,
      suspended: list.filter((r) => r.status === "suspended").length,
    };
  }, [data]);

  const rows = useMemo(
    () =>
      (data ?? []).filter((r) => {
        if (!match(q, r.name, r.email, r.plate, r.phone)) return false;
        if (f === "review") return r.verificationStatus === "pending";
        if (f === "online") return r.isOnline;
        if (f === "busy") return r.activeJobs > 0;
        if (f === "offline") return !r.isOnline && r.status === "active";
        if (f === "suspended") return r.status === "suspended";
        return true;
      }),
    [data, q, f],
  );

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Riders"
        description="Fleet availability, load and document checks. Only verified riders can go online or accept jobs."
        actions={
          stats.review > 0 ? (
            <Button variant="accent" onClick={() => setF("review")}>
              <IdentificationCard size={16} /> {stats.review} waiting for review
            </Button>
          ) : undefined
        }
      />
      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-5">
        <Stat label="Riders" value={stats.total} />
        <Stat label="Online now" value={stats.online} tone="text-ok" />
        <Stat label="On a job" value={stats.busy} />
        <Stat label="Awaiting review" value={stats.review} tone={stats.review ? "text-info" : undefined} />
        <Stat label="Suspended" value={stats.suspended} tone={stats.suspended ? "text-urgent" : undefined} />
      </div>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchBox value={q} onChange={setQ} placeholder="Name, email, phone or plate" />
        <div className="overflow-x-auto">
          <Segmented<RiderFilter>
            size="sm"
            value={f}
            onChange={setF}
            options={[
              { value: "all", label: "All" },
              { value: "review", label: <>Needs review {stats.review > 0 && <span className="font-mono text-[11px]">{stats.review}</span>}</> },
              { value: "online", label: "Online" },
              { value: "busy", label: "On a job" },
              { value: "offline", label: "Offline" },
              { value: "suspended", label: "Suspended" },
            ]}
          />
        </div>
      </div>
      <TableShell
        loading={isLoading}
        empty={rows.length === 0 ? <EmptyState icon={<Motorcycle size={22} />} title="No riders match" body="Try a different filter or search." /> : null}
      >
        <table className="w-full text-left text-[13px]">
          <thead className="hidden border-b border-line bg-surface-2 text-[11.5px] text-muted md:table-header-group">
            <tr>
              <th className="py-2.5 pr-3 pl-4 font-medium">Rider</th>
              <th className="px-3 font-medium">Availability</th>
              <th className="px-3 font-medium">Documents</th>
              <th className="px-3 font-medium">Load</th>
              <th className="hidden px-3 font-medium lg:table-cell">Vehicle</th>
              <th className="hidden px-3 font-medium lg:table-cell">Record</th>
              <th className="py-2.5 pr-4 pl-3 text-right font-medium">Account</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <RiderRowView
                key={r.id}
                r={r}
                onToggle={(s) => suspend.mutate({ id: r.id, status: s })}
                pending={suspend.isPending && suspend.variables?.id === r.id}
                onReview={() => setReviewing(r.id)}
              />
            ))}
          </tbody>
        </table>
      </TableShell>
      <VerificationDrawer riderId={reviewing} onOpenChange={(open) => !open && setReviewing(null)} />
    </div>
  );
}

function RiderRowView({
  r,
  onToggle,
  pending,
  onReview,
}: {
  r: RiderRow;
  onToggle: (s: "active" | "suspended") => void;
  pending: boolean;
  onReview: () => void;
}) {
  const suspended = r.status === "suspended";
  return (
    <tr className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:table-row md:p-0", suspended && "bg-surface-2")}>
      <td className="min-w-0 flex-1 md:py-3 md:pr-3 md:pl-4">
        <div className="flex items-center gap-3">
          <Avatar name={r.name} size={34} className={cn(suspended && "opacity-50")} />
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">{r.name}</p>
            <p className="truncate text-[11.5px] text-muted">{r.email}</p>
          </div>
        </div>
      </td>
      <td className="md:px-3 md:py-3">
        {suspended ? (
          <Badge tone="urgent">Suspended</Badge>
        ) : r.isOnline ? (
          <span className="flex items-center gap-1.5 text-[12.5px] text-ok">
            <span className="h-1.5 w-1.5 rounded-full bg-ok" /> Online
            {r.locationAt && <span className="text-[11px] text-faint">· seen {timeAgo(r.locationAt)}</span>}
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-[12.5px] text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-faint" /> Offline
          </span>
        )}
      </td>
      <td className="md:px-3 md:py-3">
        <button
          type="button"
          onClick={onReview}
          className="rounded-full transition-opacity hover:opacity-80"
          aria-label={`Review ${r.name}'s documents`}
          title={r.verificationNote ? `Note: ${r.verificationNote}` : "Open the document check"}
        >
          <VerificationBadge status={r.verificationStatus} submittedAt={r.verificationSubmittedAt} suspended={suspended} />
        </button>
      </td>
      <td className="md:px-3 md:py-3">
        <div className="flex items-center gap-2">
          <div className="flex gap-0.5">
            {[0, 1, 2].map((i) => (
              <span key={i} className={cn("h-3.5 w-1.5 rounded-sm", i < r.activeJobs ? "bg-ink" : "bg-surface-3")} />
            ))}
          </div>
          <span className="text-[12px] text-muted tnum">{r.activeJobs ? `${r.activeJobs} active` : "Free"}</span>
        </div>
      </td>
      <td className="hidden px-3 py-3 capitalize text-ink-2 lg:table-cell">
        {r.vehicle}
        {r.plate && <span className="ml-1.5 font-mono text-[11.5px] text-muted normal-case">{r.plate}</span>}
      </td>
      <td className="hidden px-3 py-3 lg:table-cell">
        <span className="flex items-center gap-3 text-[12.5px] text-ink-2 tnum">
          <span className="flex items-center gap-1" title={r.ratingCount ? `${r.ratingCount} customer ratings` : "No customer ratings yet"}>
            <Star size={12} weight="fill" className="text-high" />
            {r.rating.toFixed(1)}
            {r.ratingCount > 0 && <span className="text-faint">({r.ratingCount})</span>}
          </span>
          <span className="text-muted">{r.completedCount} delivered</span>
        </span>
      </td>
      <td className="md:py-3 md:pr-4 md:pl-3 md:text-right">
        <div className="flex items-center justify-end gap-1">
          {r.verificationStatus === "pending" && (
            <Button size="sm" variant="primary" onClick={onReview}>
              Review
            </Button>
          )}
          <Button size="sm" variant={suspended ? "secondary" : "ghost"} className={cn(!suspended && "text-urgent")} loading={pending} onClick={() => onToggle(suspended ? "active" : "suspended")}>
            {suspended ? "Reactivate" : "Suspend"}
          </Button>
        </div>
      </td>
    </tr>
  );
}

/* ------------------------------------------------------------------------- */

export function CustomersBoard() {
  const { data, isLoading } = useCustomers();
  const [q, setQ] = useState("");
  const suspend = useSuspend();
  const rows = useMemo(() => (data ?? []).filter((c) => match(q, c.name, c.email, c.phone)), [data, q]);
  const stats = useMemo(() => {
    const list = data ?? [];
    return {
      total: list.length,
      withOpen: list.filter((c) => c.openOrders > 0).length,
      orders: list.reduce((s, c) => s + c.orders, 0),
      spent: list.reduce((s, c) => s + c.spent, 0),
    };
  }, [data]);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader title="Customers" description="Who is shipping with you, and how much." />
      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-4">
        <Stat label="Customers" value={stats.total} />
        <Stat label="With open orders" value={stats.withOpen} />
        <Stat label="Orders placed" value={stats.orders} />
        <div className="bg-surface px-4 py-3">
          <p className="text-xs text-muted">Delivered revenue</p>
          <Num value={stats.spent} format={pkr} className="mt-0.5 block font-mono text-xl font-medium tracking-tight text-ink" />
        </div>
      </div>
      <div className="mt-5">
        <SearchBox value={q} onChange={setQ} placeholder="Name, email or phone" />
      </div>
      <TableShell loading={isLoading} empty={rows.length === 0 ? <EmptyState icon={<Users size={22} />} title="No customers match" body="Try a different search." /> : null}>
        <table className="w-full text-left text-[13px]">
          <thead className="hidden border-b border-line bg-surface-2 text-[11.5px] text-muted md:table-header-group">
            <tr>
              <th className="py-2.5 pr-3 pl-4 font-medium">Customer</th>
              <th className="hidden px-3 font-medium lg:table-cell">Phone</th>
              <th className="px-3 font-medium">Orders</th>
              <th className="px-3 text-right font-medium">Spent</th>
              <th className="hidden px-3 font-medium lg:table-cell">Joined</th>
              <th className="py-2.5 pr-4 pl-3 text-right font-medium">Account</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((c) => (
              <CustomerRowView key={c.id} c={c} onToggle={(s) => suspend.mutate({ id: c.id, status: s })} pending={suspend.isPending && suspend.variables?.id === c.id} />
            ))}
          </tbody>
        </table>
      </TableShell>
    </div>
  );
}

function CustomerRowView({ c, onToggle, pending }: { c: CustomerRow; onToggle: (s: "active" | "suspended") => void; pending: boolean }) {
  const suspended = c.status === "suspended";
  return (
    <tr className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:table-row md:p-0", suspended && "bg-surface-2")}>
      <td className="min-w-0 basis-full md:py-3 md:pr-3 md:pl-4">
        <div className="flex items-center gap-3">
          <Avatar name={c.name} size={34} className={cn(suspended && "opacity-50")} />
          <div className="min-w-0">
            <p className="flex items-center gap-2 truncate font-medium text-ink">
              {c.name} {suspended && <Badge tone="urgent">Suspended</Badge>}
            </p>
            <p className="truncate text-[11.5px] text-muted">{c.email}</p>
          </div>
        </div>
      </td>
      <td className="hidden px-3 py-3 font-mono text-[12px] text-ink-2 lg:table-cell">{c.phone ?? "None"}</td>
      <td className="md:px-3 md:py-3">
        <span className="text-ink tnum">{c.orders}</span>
        {c.openOrders > 0 && <span className="ml-2 text-[12px] text-info tnum">{c.openOrders} open</span>}
      </td>
      <td className="font-mono text-ink tnum md:px-3 md:py-3 md:text-right">{pkr(c.spent)}</td>
      <td className="hidden px-3 py-3 text-[12.5px] text-muted lg:table-cell">{timeAgo(c.createdAt)}</td>
      <td className="ml-auto md:py-3 md:pr-4 md:pl-3 md:text-right">
        <Button size="sm" variant={suspended ? "secondary" : "ghost"} className={cn(!suspended && "text-urgent")} loading={pending} onClick={() => onToggle(suspended ? "active" : "suspended")}>
          {suspended ? "Reactivate" : "Suspend"}
        </Button>
      </td>
    </tr>
  );
}

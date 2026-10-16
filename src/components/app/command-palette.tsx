"use client";

import { ArrowRight, Check, Lightning, MagnifyingGlass, Package, SignOut } from "@phosphor-icons/react";
import { Command } from "cmdk";
import { Dialog as D } from "radix-ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import type { Order } from "@/lib/client/types";
import type { Me } from "@/lib/client/types";
import { STATUS_LABEL } from "@/lib/domain";
import { useSignOut } from "@/lib/client/session";
import { PriorityBadge } from "./order-bits";
import { useTheme } from "./theme";
import { THEME_OPTIONS } from "./theme-switcher";

type Item = { id: string; label: string; hint?: string; icon?: React.ReactNode; run: () => void; keywords?: string[] };

const PAGES: Record<Me["role"], { label: string; href: string }[]> = {
  customer: [
    { label: "My deliveries", href: "/customer" },
    { label: "Send a parcel", href: "/customer/new" },
  ],
  rider: [
    { label: "Nearby requests", href: "/rider" },
    { label: "My jobs", href: "/rider/jobs" },
    { label: "Earnings", href: "/rider/earnings" },
    { label: "Verification", href: "/rider/verification" },
  ],
  admin: [
    { label: "Overview", href: "/admin" },
    { label: "All orders", href: "/admin/orders" },
    { label: "Urgent orders", href: "/admin/orders?priority=URGENT&status=OPEN" },
    { label: "Riders", href: "/admin/riders" },
    { label: "Customers", href: "/admin/customers" },
    { label: "Peak hour simulator", href: "/admin?simulate=1" },
  ],
};

export function CommandPalette({ open, onOpenChange, role }: { open: boolean; onOpenChange: (v: boolean) => void; role: Me["role"] }) {
  const router = useRouter();
  const { mode, setMode } = useTheme();
  const signOut = useSignOut();
  const [q, setQ] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const search = q.trim();
  const { data: orders } = useQuery({
    queryKey: ["palette", role, role === "admin" ? search : ""],
    queryFn: async () => {
      if (role === "admin") return (await api<{ items: Order[] }>(`/api/orders?pageSize=8&q=${encodeURIComponent(search)}`)).items;
      return (await api<{ items: Order[] }>(`/api/orders`)).items;
    },
    enabled: open && (role !== "admin" || search.length >= 2),
    staleTime: 10_000,
  });

  const go = (href: string) => {
    onOpenChange(false);
    setQ("");
    router.push(href);
  };
  const orderHref = (o: Order) => (role === "admin" ? `/admin/orders?order=${o.id}` : role === "rider" ? `/rider/jobs/${o.id}` : `/customer/orders/${o.id}`);

  const actions: Item[] = [
    ...THEME_OPTIONS.map((t) => ({
      id: `theme-${t.value}`,
      label: t.value === "system" ? "Use system theme" : `Switch to ${t.label.toLowerCase()} theme`,
      hint: mode === t.value ? "current" : undefined,
      keywords: ["theme", "appearance", "dark mode", "light mode"],
      icon: <t.icon size={16} />,
      run: () => {
        setMode(t.value);
        onOpenChange(false);
      },
    })),
    {
      id: "out",
      label: "Sign out",
      icon: <SignOut size={16} />,
      run: () => {
        onOpenChange(false);
        void signOut();
      },
    },
  ];

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-[rgb(8_10_14/0.4)] backdrop-blur-[2px]" />
        <D.Content className="fixed top-[12dvh] left-1/2 z-50 w-[calc(100%-24px)] max-w-[560px] -translate-x-1/2 overflow-hidden rounded-[16px] border border-line bg-surface shadow-lg outline-none data-[state=open]:animate-[pop-in_160ms_ease-out]">
          <D.Title className="sr-only">Command palette</D.Title>
          <D.Description className="sr-only">Search orders and jump to pages</D.Description>
          <Command label="Command palette" shouldFilter={role !== "admin" || search.length < 2} className="flex flex-col">
            <div className="flex items-center gap-2.5 border-b border-line px-4">
              <MagnifyingGlass size={17} className="text-muted" />
              <Command.Input
                value={q}
                onValueChange={setQ}
                placeholder={role === "admin" ? "Search orders by code, address, customer or rider" : "Search your orders or jump to a page"}
                className="h-13 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint"
              />
            </div>
            <Command.List className="scroll-thin max-h-[52dvh] overflow-y-auto p-2 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-faint">
              <Command.Empty className="px-3 py-8 text-center text-sm text-muted">No matches.</Command.Empty>
              {orders && orders.length > 0 && (
                <Command.Group heading="Orders">
                  {orders.slice(0, 8).map((o) => (
                    <Row key={o.id} value={`${o.code} ${o.pickup.address} ${o.drop.address} ${o.customer?.name ?? ""} ${o.rider?.name ?? ""}`} onSelect={() => go(orderHref(o))}>
                      <Package size={16} className="text-muted" />
                      <span className="font-mono text-[12.5px] text-ink">{o.code}</span>
                      <span className="min-w-0 flex-1 truncate text-[13px] text-muted">
                        {o.pickup.address.split(",")[0]} to {o.drop.address.split(",")[0]}
                      </span>
                      <PriorityBadge priority={o.priority} quiet />
                      <span className="text-xs text-faint">{STATUS_LABEL[o.status]}</span>
                    </Row>
                  ))}
                </Command.Group>
              )}
              <Command.Group heading="Go to">
                {PAGES[role].map((p) => (
                  <Row key={p.href} value={p.label} onSelect={() => go(p.href)}>
                    {p.label.includes("simulator") ? <Lightning size={16} className="text-muted" /> : <ArrowRight size={16} className="text-muted" />}
                    <span className="text-[13.5px] text-ink-2">{p.label}</span>
                  </Row>
                ))}
              </Command.Group>
              <Command.Group heading="Actions">
                {actions.map((a) => (
                  <Row key={a.id} value={a.label} keywords={a.keywords} onSelect={a.run}>
                    <span className="text-muted">{a.icon}</span>
                    <span className="flex-1 text-[13.5px] text-ink-2">{a.label}</span>
                    {a.hint && (
                      <span className="inline-flex items-center gap-1 text-xs text-faint">
                        <Check size={12} weight="bold" /> {a.hint}
                      </span>
                    )}
                  </Row>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function Row({ children, onSelect, value, keywords }: { children: React.ReactNode; onSelect: () => void; value: string; keywords?: string[] }) {
  return (
    <Command.Item
      value={value}
      keywords={keywords}
      onSelect={onSelect}
      className="flex h-10 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 data-[selected=true]:bg-surface-3"
    >
      {children}
    </Command.Item>
  );
}

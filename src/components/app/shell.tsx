"use client";

import {
  ChartLineUp,
  Gear,
  IdentificationCard,
  MagnifyingGlass,
  Package,
  Plus,
  Motorcycle,
  SignOut,
  Users,
  ListBullets,
  Wallet,
  type Icon,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Kbd } from "@/components/ui/kbd";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { useMe, useUnread } from "@/lib/client/hooks";
import { LiveProvider } from "@/lib/client/live";
import { useSignOut } from "@/lib/client/session";
import type { Me } from "@/lib/client/types";
import { CommandPalette } from "./command-palette";
import { LiveIndicator } from "./live-indicator";
import { NotificationBell } from "./notifications";
import { Logo } from "./logo";
import { useTheme } from "./theme";
import { THEME_OPTIONS } from "./theme-switcher";

type NavItem = { href: string; label: string; icon: Icon; exact?: boolean };
/** A count (unread messages) or a dot (something needs attention) drawn on a nav item. */
type NavBadge = { count?: number; dot?: boolean; label: string };

const NAV: Record<Me["role"], NavItem[]> = {
  customer: [
    { href: "/customer", label: "Deliveries", icon: Package, exact: true },
    { href: "/customer/new", label: "Send a parcel", icon: Plus },
  ],
  rider: [
    { href: "/rider", label: "Requests", icon: MagnifyingGlass, exact: true },
    { href: "/rider/jobs", label: "My jobs", icon: Motorcycle },
    { href: "/rider/earnings", label: "Earnings", icon: Wallet },
    { href: "/rider/verification", label: "Verify", icon: IdentificationCard },
  ],
  admin: [
    { href: "/admin", label: "Overview", icon: ChartLineUp, exact: true },
    { href: "/admin/orders", label: "Orders", icon: ListBullets },
    { href: "/admin/riders", label: "Riders", icon: Motorcycle },
    { href: "/admin/customers", label: "Customers", icon: Users },
  ],
};

const ROLE_LABEL: Record<Me["role"], string> = { customer: "Customer", rider: "Rider", admin: "Operations" };

export function AppShell({ role, children }: { role: Me["role"]; children: ReactNode }) {
  const { data: me } = useMe();
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Unread chat counts drive the badges; only the two roles that have conversations ask for them.
  const { data: unread } = useUnread(role !== "admin");
  const unreadTotal = Object.values(unread ?? {}).reduce((a, b) => a + b, 0);
  const verification = me?.rider?.verificationStatus;
  const needsVerification = role === "rider" && !!verification && verification !== "verified";

  const nav = useMemo(
    // A verified rider has nothing to do on the verification screen, so it leaves the nav.
    () => NAV[role].filter((n) => n.href !== "/rider/verification" || needsVerification),
    [role, needsVerification],
  );

  const badgeFor = (href: string): NavBadge | null => {
    if (unreadTotal > 0 && ((role === "rider" && href === "/rider/jobs") || (role === "customer" && href === "/customer")))
      return { count: unreadTotal, label: `${unreadTotal} unread ${unreadTotal === 1 ? "message" : "messages"}` };
    if (needsVerification && href === "/rider/verification")
      return { dot: true, label: verification === "rejected" ? "Documents rejected" : verification === "pending" ? "Under review" : "Verification needed" };
    return null;
  };

  const isActive = (n: NavItem) => (n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(n.href + "/"));

  return (
    <LiveProvider me={me ?? null}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
        {/* Sidebar (desktop) */}
        <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface lg:flex">
          <div className="flex h-16 items-center justify-between px-5">
            <Link href={nav[0].href} aria-label="LogiPulse home">
              <Logo />
            </Link>
            <div className="flex items-center gap-1">
              <LiveIndicator withLabel={false} />
              <NotificationBell />
            </div>
          </div>
          <button
            onClick={() => setPaletteOpen(true)}
            className="mx-3 mb-3 flex h-9 items-center gap-2 rounded-[10px] border border-line bg-surface-2 px-3 text-[13px] text-muted transition-colors hover:border-line-strong hover:text-ink-2"
          >
            <MagnifyingGlass size={15} />
            <span className="flex-1 text-left">Search or jump to</span>
            <Kbd>⌘K</Kbd>
          </button>
          <nav className="flex flex-col gap-0.5 px-3">
            <p className="px-2.5 pt-3 pb-1.5 text-[11px] font-medium text-faint">{ROLE_LABEL[role]}</p>
            {nav.map((n) => {
              const active = isActive(n);
              const badge = badgeFor(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn(
                    "group flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-[13.5px] font-medium transition-colors",
                    active ? "bg-surface-3 text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <n.icon size={18} weight={active ? "fill" : "regular"} className={active ? "text-ink" : "text-faint group-hover:text-ink-2"} />
                  {n.label}
                  {badge && (
                    <span className="ml-auto" title={badge.label}>
                      {badge.count ? (
                        <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 font-mono text-[10.5px] font-semibold text-accent-ink tnum">
                          {badge.count > 9 ? "9+" : badge.count}
                        </span>
                      ) : (
                        <span className="relative flex h-2 w-2">
                          <span className="absolute inset-0 animate-ping rounded-full bg-high/70" />
                          <span className="relative h-2 w-2 rounded-full bg-high" />
                        </span>
                      )}
                      <span className="sr-only">{badge.label}</span>
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto border-t border-line p-3">
            <UserMenu me={me} />
          </div>
        </aside>

        {/* Main */}
        <div className="flex min-w-0 flex-col">
          {/* Mobile top bar */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/85 px-4 backdrop-blur-md lg:hidden">
            <Link href={nav[0].href} aria-label="LogiPulse home">
              <Logo />
            </Link>
            <div className="flex items-center gap-1.5">
              <LiveIndicator />
              <NotificationBell />
              <button onClick={() => setPaletteOpen(true)} className="grid h-9 w-9 place-items-center rounded-[10px] text-muted hover:bg-surface-3" aria-label="Search">
                <MagnifyingGlass size={18} />
              </button>
              <UserMenu me={me} compact />
            </div>
          </header>
          <main className="flex-1 pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-0">{children}</main>
        </div>

        {/* Mobile tab bar */}
        <nav className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
          {nav.map((n) => {
            const active = isActive(n);
            const badge = badgeFor(n.href);
            return (
              <Link key={n.href} href={n.href} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-ink" : "text-faint")}>
                <span className="relative">
                  <n.icon size={22} weight={active ? "fill" : "regular"} />
                  {badge && (
                    <span className="absolute -top-1 -right-2">
                      {badge.count ? (
                        <span className="inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-semibold text-accent-ink tnum">
                          {badge.count > 9 ? "9+" : badge.count}
                        </span>
                      ) : (
                        <span className="block h-2 w-2 rounded-full bg-high ring-2 ring-surface" />
                      )}
                      <span className="sr-only">{badge.label}</span>
                    </span>
                  )}
                </span>
                {n.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} role={role} />
    </LiveProvider>
  );
}

function UserMenu({ me, compact }: { me?: Me; compact?: boolean }) {
  const signOut = useSignOut();
  const { mode, setMode } = useTheme();
  if (!me) return compact ? <Skeleton className="h-8 w-8 rounded-full" /> : <Skeleton className="h-11 w-full" />;
  return (
    <Menu>
      <MenuTrigger asChild>
        {compact ? (
          <button aria-label="Account" className="rounded-full">
            <Avatar name={me.name} size={32} />
          </button>
        ) : (
          <button className="flex w-full items-center gap-2.5 rounded-[10px] p-1.5 text-left transition-colors hover:bg-surface-2">
            <Avatar name={me.name} size={34} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-ink">{me.name}</span>
              <span className="block truncate text-xs text-muted">{me.email}</span>
            </span>
            <Gear size={16} className="text-faint" />
          </button>
        )}
      </MenuTrigger>
      <MenuContent align={compact ? "end" : "start"}>
        <MenuLabel>Signed in as {ROLE_LABEL[me.role]}</MenuLabel>
        <MenuSeparator />
        <MenuLabel>Theme</MenuLabel>
        <MenuRadioGroup value={mode} onValueChange={setMode} label="Theme">
          {THEME_OPTIONS.map((o) => (
            <MenuRadioItem key={o.value} value={o.value} icon={<o.icon size={16} />}>
              {o.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem icon={<SignOut size={16} />} onSelect={signOut} danger>
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

/** Consistent page header: title, optional description and actions. */
export function PageHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

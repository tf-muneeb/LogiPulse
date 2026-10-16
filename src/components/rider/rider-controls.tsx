"use client";

import { CaretDown, Crosshair, MapPin, NavigationArrow, SealWarning } from "@phosphor-icons/react";
import { Popover } from "radix-ui";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import { api, errorMessage } from "@/lib/client/api";
import { qk, useMe } from "@/lib/client/hooks";
import type { Me } from "@/lib/client/types";
import { AREAS } from "@/lib/geo";
import { useRiderLocation } from "./rider-location";

export function OnlineToggle({ className }: { className?: string }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const online = !!me?.rider?.isOnline;
  // The server refuses to put an ineligible rider online; the control says so before they tap.
  const canWork = !!me?.rider?.canWork;
  const toggle = async (v: boolean) => {
    qc.setQueryData<Me>(qk.me, (old) => (old?.rider ? { ...old, rider: { ...old.rider, isOnline: v } } : old));
    try {
      await api("/api/rider/online", { method: "PUT", json: { isOnline: v } });
      toast(v ? "You're online. New requests will reach you." : "You're offline. You won't get new requests.");
    } catch (e) {
      toast.error(errorMessage(e));
      void qc.invalidateQueries({ queryKey: qk.me });
    }
  };
  if (me && !canWork) {
    return (
      <Link
        href="/rider/verification"
        className={cn("flex h-10 items-center gap-2 rounded-[10px] border border-high-line bg-high-soft px-3 text-[13px] font-medium text-high", className)}
        title="Only approved drivers with a valid licence can go online"
      >
        <SealWarning size={16} /> {me.rider?.licenseExpired ? "Licence expired" : "Not approved"}
      </Link>
    );
  }
  return (
    <label className={cn("flex h-10 cursor-pointer items-center gap-3 rounded-[10px] border px-3 transition-colors", online ? "border-accent-strong/50 bg-accent-soft" : "border-line bg-surface", className)}>
      <span className="text-[13px] font-medium text-ink">{online ? "Online" : "Offline"}</span>
      <Switch checked={online} onChange={toggle} label="Online status" disabled={!me} />
    </label>
  );
}

export function LocationPicker({ className }: { className?: string }) {
  const { label, source, setArea, startGps, gpsError } = useRiderLocation();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button className={cn("flex h-10 min-w-0 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13px] text-ink-2 shadow-sm hover:border-line-strong", className)}>
          {source === "gps" ? <NavigationArrow size={15} weight="fill" className="text-ok" /> : <MapPin size={15} className="text-muted" />}
          <span className="truncate">{label}</span>
          <CaretDown size={12} className="text-faint" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className="z-50 w-72 rounded-[14px] border border-line bg-surface p-1.5 shadow-lg data-[state=open]:animate-[pop-in_140ms_ease-out]">
          <Popover.Close asChild>
            <button onClick={startGps} className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[13px] hover:bg-surface-3">
              <Crosshair size={16} className="text-ink" />
              <span>
                <span className="block font-medium text-ink">Use live GPS</span>
                <span className="block text-xs text-muted">Distances update as you move</span>
              </span>
            </button>
          </Popover.Close>
          {gpsError && <p className="px-2.5 pb-1 text-xs text-urgent">{gpsError}</p>}
          <p className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-faint">Or set your area</p>
          <div className="scroll-thin max-h-64 overflow-y-auto">
            {AREAS.map((a) => (
              <Popover.Close asChild key={a.name}>
                <button onClick={() => setArea(a.name)} className={cn("flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] text-ink-2 hover:bg-surface-3", label === a.name && "bg-surface-3 text-ink")}>
                  <MapPin size={14} className="text-faint" />
                  {a.name}
                </button>
              </Popover.Close>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

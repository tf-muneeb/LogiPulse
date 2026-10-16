"use client";

import { Check } from "@phosphor-icons/react";
import { DropdownMenu as M } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({ children, align = "end" }: { children: ReactNode; align?: "start" | "end" }) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={6}
        className="z-50 min-w-52 rounded-[12px] border border-line bg-surface p-1 shadow-lg data-[state=open]:animate-[pop-in_140ms_ease-out]"
      >
        {children}
      </M.Content>
    </M.Portal>
  );
}

export function MenuItem({
  children,
  onSelect,
  danger,
  icon,
}: {
  children: ReactNode;
  onSelect?: () => void;
  danger?: boolean;
  icon?: ReactNode;
}) {
  return (
    <M.Item
      onSelect={onSelect}
      className={cn(
        "flex h-9 cursor-pointer select-none items-center gap-2.5 rounded-[8px] px-2.5 text-[13px] outline-none data-[highlighted]:bg-surface-3",
        danger ? "text-urgent" : "text-ink-2 data-[highlighted]:text-ink",
      )}
    >
      {icon && <span className="text-muted">{icon}</span>}
      {children}
    </M.Item>
  );
}

export function MenuRadioGroup<T extends string>({
  value,
  onValueChange,
  label,
  children,
}: {
  value: T;
  onValueChange: (v: T) => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <M.RadioGroup value={value} onValueChange={(v) => onValueChange(v as T)} aria-label={label}>
      {children}
    </M.RadioGroup>
  );
}

export function MenuRadioItem({ value, icon, children }: { value: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <M.RadioItem
      value={value}
      className="flex h-9 cursor-pointer select-none items-center gap-2.5 rounded-[8px] px-2.5 text-[13px] text-ink-2 outline-none data-[highlighted]:bg-surface-3 data-[highlighted]:text-ink data-[state=checked]:text-ink"
    >
      {icon && <span className="text-muted">{icon}</span>}
      <span className="flex-1">{children}</span>
      <M.ItemIndicator>
        <Check size={14} weight="bold" className="text-ink" />
      </M.ItemIndicator>
    </M.RadioItem>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-faint">{children}</div>;
}

export const MenuSeparator = () => <M.Separator className="my-1 h-px bg-line" />;

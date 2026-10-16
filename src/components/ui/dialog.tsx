"use client";

import { X } from "@phosphor-icons/react";
import { Dialog as D } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  title,
  description,
  children,
  className,
  side,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  /** "right" renders a side drawer on desktop; dialogs become bottom sheets on mobile either way. */
  side?: "right";
}) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-40 bg-[rgb(8_10_14/0.42)] backdrop-blur-[2px] data-[state=open]:animate-[fade-in_160ms_ease-out]" />
      <D.Content
        className={cn(
          "fixed z-50 flex max-h-[92dvh] flex-col border border-line bg-surface shadow-lg outline-none",
          "inset-x-0 bottom-0 rounded-t-[18px] data-[state=open]:animate-[sheet-up_260ms_cubic-bezier(0.16,1,0.3,1)]",
          side === "right"
            ? "sm:inset-y-2 sm:right-2 sm:left-auto sm:bottom-auto sm:h-[calc(100dvh-16px)] sm:max-h-none sm:w-[460px] sm:rounded-[16px] sm:data-[state=open]:animate-[drawer-in_280ms_cubic-bezier(0.16,1,0.3,1)]"
            : "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-full sm:max-w-[480px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[16px] sm:data-[state=open]:animate-[pop-in_200ms_cubic-bezier(0.16,1,0.3,1)]",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <D.Title className="text-[15px] font-semibold tracking-tight text-ink">{title}</D.Title>
            {description ? (
              <D.Description className="mt-0.5 text-[13px] text-muted">{description}</D.Description>
            ) : (
              <D.Description className="sr-only">{title}</D.Description>
            )}
          </div>
          <D.Close className="-mr-1.5 grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-ink" aria-label="Close">
            <X size={16} />
          </D.Close>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">{children}</div>
      </D.Content>
    </D.Portal>
  );
}

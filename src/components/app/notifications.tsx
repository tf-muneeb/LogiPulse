"use client";

import { Bell, BellRinging, BellSlash, CheckCircle, Info, WarningCircle, X } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Popover } from "radix-ui";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { api, errorMessage } from "@/lib/client/api";
import { qk, useNotifications } from "@/lib/client/hooks";
import { disablePush, enablePush, onForegroundMessage, pushConfigured, pushPermission, secureContextOk, type PushState } from "@/lib/client/push";
import { timeAgo } from "@/lib/format";

const ICON: Record<string, { icon: typeof Bell; tone: string }> = {
  "verification.approved": { icon: CheckCircle, tone: "text-ok" },
  "verification.rejected": { icon: WarningCircle, tone: "text-urgent" },
  "verification.submitted": { icon: Info, tone: "text-info" },
  "order.cancelled": { icon: WarningCircle, tone: "text-urgent" },
  "order.delivered": { icon: CheckCircle, tone: "text-ok" },
};

/**
 * The notification bell. It reads the server's record of what happened, so it is correct
 * whether or not the person ever allowed push; push only decides whether their device also
 * buzzes. Enabling push lives in here too, next to the thing it affects.
 */
export function NotificationBell({ className }: { className?: string }) {
  const { data, isLoading } = useNotifications();
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const unread = data?.unread ?? 0;

  // Register silently when permission was already granted on this device before, and show a
  // foreground message as a toast instead of a system notification.
  const seen = useRef(false);
  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    if (!pushConfigured()) return;
    if (pushPermission() === "granted") void enablePush().then(setPush);
    let off: (() => void) | undefined;
    void onForegroundMessage((msg) => {
      // Same id as the live-stream toast for this event, so a person watching the app
      // sees one message, not the SSE copy and the push copy stacked on top of each other.
      toast(msg.title, {
        id: msg.type && msg.orderId ? `${msg.type}:${msg.orderId}` : undefined,
        description: msg.body,
        action: msg.link && msg.link !== "/" ? { label: "Open", onClick: () => router.push(msg.link) } : undefined,
      });
      void qc.invalidateQueries({ queryKey: qk.notifications });
    }).then((fn) => (off = fn));
    return () => off?.();
  }, [qc, router]);

  const markRead = useCallback(
    async (id?: number) => {
      await api("/api/notifications", { method: "POST", json: id ? { id } : {} }).catch(() => {});
      void qc.invalidateQueries({ queryKey: qk.notifications });
    },
    [qc],
  );

  const togglePush = async () => {
    setBusy(true);
    try {
      if (push?.token) {
        await disablePush(push.token);
        setPush({ supported: true, permission: pushPermission(), token: null });
        toast("Push notifications turned off for this device");
      } else {
        const next = await enablePush({ prompt: true });
        setPush(next);
        if (next.token) toast.success("Push notifications on", { description: "This device will buzz for deliveries and approvals." });
        else toast.error(next.reason ?? "Couldn't turn on push notifications");
      }
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    try {
      const r = await api<{ pushResult: string | null }>("/api/notifications/test", { method: "POST" });
      void qc.invalidateQueries({ queryKey: qk.notifications });
      // The server reports what actually happened rather than assuming success.
      if (r.pushResult?.startsWith("sent_")) toast.success("Test notification sent to this device");
      else if (r.pushResult === "no_devices") toast.warning("No device is registered yet. Turn push on first.");
      else toast.error(`Push did not go out: ${r.pushResult ?? "unknown"}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v && unread > 0) void markRead();
      }}
    >
      <Popover.Trigger asChild>
        <button
          className={cn("relative grid h-9 w-9 place-items-center rounded-[10px] text-muted transition-colors hover:bg-surface-3 hover:text-ink", className)}
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        >
          {unread > 0 ? <BellRinging size={18} weight="fill" className="text-ink" /> : <Bell size={18} />}
          {unread > 0 && (
            <span className="absolute top-1 right-1 inline-flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-accent px-1 font-mono text-[9.5px] font-semibold text-accent-ink tnum">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 flex max-h-[min(70dvh,560px)] w-[min(92vw,380px)] flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-lg data-[state=open]:animate-[pop-in_140ms_ease-out]"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold text-ink">Notifications</p>
            <Popover.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded-lg text-faint hover:bg-surface-3 hover:text-ink" aria-label="Close">
                <X size={14} />
              </button>
            </Popover.Close>
          </div>

          <PushRow push={push} busy={busy} onToggle={togglePush} onTest={sendTest} />

          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="space-y-3 p-4">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-12 rounded-[10px]" />
                ))}
              </div>
            ) : !data || data.items.length === 0 ? (
              <p className="px-5 py-10 text-center text-[13px] text-muted">Nothing yet. Updates about your deliveries land here.</p>
            ) : (
              <ul className="divide-y divide-line">
                <AnimatePresence initial={false}>
                  {data.items.map((n) => {
                    const meta = ICON[n.type] ?? { icon: Info, tone: "text-muted" };
                    const Icon = meta.icon;
                    return (
                      <motion.li key={n.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <button
                          onClick={() => {
                            setOpen(false);
                            void markRead(n.id);
                            router.push(n.link);
                          }}
                          className={cn("flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2", !n.readAt && "bg-accent-soft/40")}
                        >
                          <Icon size={17} className={cn("mt-0.5 shrink-0", meta.tone)} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-medium text-ink">{n.title}</span>
                            <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{n.body}</span>
                            <span className="mt-1 block text-[11px] text-faint">
                              {timeAgo(n.createdAt)}
                              {n.pushedAt && " · pushed to your device"}
                            </span>
                          </span>
                          {!n.readAt && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
                        </button>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PushRow({ push, busy, onToggle, onTest }: { push: PushState | null; busy: boolean; onToggle: () => void; onTest: () => void }) {
  if (!pushConfigured()) {
    return (
      <p className="border-b border-line bg-surface-2 px-4 py-2.5 text-[11.5px] text-muted">
        Push notifications aren&apos;t configured on this deployment. In-app notifications still work.
      </p>
    );
  }
  const on = !!push?.token;
  const blocked = push?.permission === "denied" || pushPermission() === "denied";
  return (
    <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-2.5">
      {on ? <BellRinging size={15} className="text-ok" /> : <BellSlash size={15} className="text-faint" />}
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-medium text-ink">{on ? "Push on for this device" : blocked ? "Push blocked by the browser" : "Push off for this device"}</p>
        {!on && (
          <p className="text-[11px] text-muted">
            {blocked
              ? "Allow notifications for this site in your browser settings."
              : !secureContextOk()
                ? "Needs HTTPS (or localhost)."
                : "Get told when a delivery changes, even with LogiPulse closed."}
          </p>
        )}
      </div>
      {on && (
        <Button size="sm" variant="ghost" onClick={onTest} disabled={busy}>
          Test
        </Button>
      )}
      <Button size="sm" variant={on ? "ghost" : "primary"} onClick={onToggle} loading={busy} disabled={blocked && !on}>
        {on ? "Turn off" : "Turn on"}
      </Button>
    </div>
  );
}

"use client";

import { ArrowRight, ChatCircleDots, Clock, IdentificationCard, XCircle } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useMe, useMyOrders, useUnread } from "@/lib/client/hooks";
import { ACTIVE_STATUSES } from "@/lib/domain";
import { timeAgo } from "@/lib/format";

/**
 * "1 unread message" box on the rider's main screen. One unread thread links straight into
 * that job's chat; several link to the job list, where each row carries its own count.
 */
export function UnreadMessages({ className }: { className?: string }) {
  const { data: unread } = useUnread();
  const { data: orders } = useMyOrders();

  const threads = useMemo(() => {
    const counts = unread ?? {};
    return (orders ?? [])
      .filter((o) => (counts[o.id] ?? 0) > 0)
      .map((o) => ({ order: o, count: counts[o.id] }))
      .sort((a, b) => (ACTIVE_STATUSES.includes(b.order.status) ? 1 : 0) - (ACTIVE_STATUSES.includes(a.order.status) ? 1 : 0));
  }, [unread, orders]);

  const total = threads.reduce((s, t) => s + t.count, 0);
  const single = threads.length === 1 ? threads[0] : null;
  const href = single ? `/rider/jobs/${single.order.id}?tab=chat` : "/rider/jobs";

  return (
    <AnimatePresence initial={false}>
      {total > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -8, height: 0 }}
          animate={{ opacity: 1, y: 0, height: "auto" }}
          exit={{ opacity: 0, y: -8, height: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 32 }}
          className={cn("overflow-hidden", className)}
        >
          <Link
            href={href}
            className="group flex items-center gap-3 rounded-[14px] border border-accent-strong/40 bg-accent-soft px-4 py-3 transition-colors hover:border-accent-strong/70"
          >
            <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
              <ChatCircleDots size={18} weight="fill" />
              <span className="absolute -top-0.5 -right-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ink px-1 font-mono text-[10.5px] font-semibold text-bg tnum">
                {total > 9 ? "9+" : total}
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-semibold text-ink">
                {total} unread {total === 1 ? "message" : "messages"}
                {threads.length > 1 && <span className="font-normal text-ink-2"> across {threads.length} jobs</span>}
              </span>
              <span className="block truncate text-[12px] text-ink-2">
                {single ? (
                  <>
                    {single.order.customer?.name?.split(" ")[0] ?? "Customer"} on <span className="font-mono">{single.order.code}</span> · updated {timeAgo(single.order.timestamps.updated)}
                  </>
                ) : (
                  "Open My jobs to see which customers are waiting on you"
                )}
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-accent-text">
              Open chat <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Riders can browse the request pool while their documents are checked, but they can't go
 * online or accept anything, so the reason is stated where they'd try.
 */
export function VerificationGate({ className }: { className?: string }) {
  const { data: me } = useMe();
  const status = me?.rider?.verificationStatus;
  if (!me?.rider || !status) return null;
  // An approved driver whose licence has lapsed is just as blocked as an unapproved one.
  if (status === "verified" && !me.rider.licenseExpired) return null;

  if (status === "verified" && me.rider.licenseExpired) {
    return (
      <div className={cn("flex flex-col gap-3 rounded-[14px] border border-urgent-line bg-urgent-soft px-4 py-3.5 text-urgent sm:flex-row sm:items-center", className)}>
        <XCircle size={20} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold">Your driving licence has expired</p>
          <p className="mt-0.5 text-[12.5px] leading-relaxed opacity-90">You can&apos;t go online until you upload a renewed licence.</p>
        </div>
        <Link href="/rider/verification" className="shrink-0">
          <Button size="sm" variant="primary">
            Update licence <ArrowRight size={14} />
          </Button>
        </Link>
      </div>
    );
  }

  const copy = {
    unverified: {
      icon: IdentificationCard,
      title: "Create your driver profile to start earning",
      body: "Your details, CNIC, licence and vehicle photos. Operations approves most drivers within minutes.",
      cta: "Create profile",
      tone: "border-line-strong bg-surface-2 text-ink",
    },
    pending: {
      icon: Clock,
      title: "Application under review",
      body: "You can look through nearby requests, but you can't go online or accept a delivery until operations approves you.",
      cta: "View application",
      tone: "border-info/30 bg-info-soft text-info",
    },
    rejected: {
      icon: XCircle,
      title: "Your application was rejected",
      body: me.rider.verificationNote ? `Operations said: “${me.rider.verificationNote}”` : "Correct what operations asked for and submit again.",
      cta: "Fix and resubmit",
      tone: "border-urgent-line bg-urgent-soft text-urgent",
    },
    verified: { icon: IdentificationCard, title: "", body: "", cta: "", tone: "" },
  }[status];

  const Icon = copy.icon;
  return (
    <div className={cn("flex flex-col gap-3 rounded-[14px] border px-4 py-3.5 sm:flex-row sm:items-center", copy.tone, className)}>
      <Icon size={20} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold">{copy.title}</p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed opacity-90">{copy.body}</p>
      </div>
      <Link href="/rider/verification" className="shrink-0">
        <Button size="sm" variant="primary">
          {copy.cta} <ArrowRight size={14} />
        </Button>
      </Link>
    </div>
  );
}

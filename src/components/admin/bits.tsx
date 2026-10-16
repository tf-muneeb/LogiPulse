"use client";

import {
  ArrowBendUpLeft,
  ArrowUp,
  CheckCircle,
  Lightning,
  Package,
  Power,
  Truck,
  UserCirclePlus,
  XCircle,
} from "@phosphor-icons/react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { FeedItem } from "@/lib/client/types";
import { orderCode, PRIORITY_LABEL, STATUS_LABEL, type OrderStatus, type Priority } from "@/lib/domain";

/** Counts smoothly to the new value instead of snapping, so live changes are noticeable. */
export function Num({ value, format, className }: { value: number; format?: (n: number) => string; className?: string }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => (format ? format(v) : Math.round(v).toLocaleString("en-PK")));
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.7, ease: [0.16, 1, 0.3, 1] });
    return () => c.stop();
  }, [mv, value]);
  return <motion.span className={cn("tnum", className)}>{text}</motion.span>;
}

export function SectionTitle({ children, aside, className }: { children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <h2 className="text-[13.5px] font-semibold text-ink">{children}</h2>
      {aside && <div className="flex items-center gap-2 text-xs text-muted">{aside}</div>}
    </div>
  );
}

type Described = { icon: ReactNode; tone: string; text: ReactNode };

/** Human sentence for an activity event. */
export function describeEvent(e: FeedItem): Described {
  const d = e.data as { status?: OrderStatus; from?: string; priority?: Priority; riderName?: string; by?: string; reopened?: boolean; isOnline?: boolean; suspended?: boolean };
  const code = e.orderId ? <span className="font-mono text-ink">{orderCode(e.orderId)}</span> : null;
  const who = <span className="font-medium text-ink">{e.actorName ?? "System"}</span>;
  const prio = d.priority && d.priority !== "NORMAL" ? <span className={d.priority === "URGENT" ? "text-urgent" : "text-high"}> {PRIORITY_LABEL[d.priority].toLowerCase()}</span> : null;
  switch (e.type) {
    case "order.created":
      return d.reopened
        ? { icon: <ArrowBendUpLeft size={13} />, tone: "bg-high-soft text-high", text: <>{code} is back in the pool</> }
        : { icon: <Package size={13} />, tone: "bg-surface-3 text-ink-2", text: <>{who} booked{prio} {code}</> };
    case "order.accepted":
      return { icon: <CheckCircle size={13} weight="fill" />, tone: "bg-info-soft text-info", text: <>{who} accepted {code}</> };
    case "order.assigned":
      return { icon: <UserCirclePlus size={13} />, tone: "bg-info-soft text-info", text: <>{who} assigned {code} to {d.riderName}</> };
    case "order.status":
      return {
        icon: d.status === "DELIVERED" ? <CheckCircle size={13} weight="fill" /> : <Truck size={13} />,
        tone: d.status === "DELIVERED" ? "bg-ok-soft text-ok" : "bg-surface-3 text-ink-2",
        text: <>{code} {d.status ? STATUS_LABEL[d.status].toLowerCase() : "updated"} by {who}</>,
      };
    case "order.released":
      return { icon: <ArrowBendUpLeft size={13} />, tone: "bg-high-soft text-high", text: <>{who} released {code}</> };
    case "order.cancelled":
      return { icon: <XCircle size={13} />, tone: "bg-surface-3 text-muted", text: <>{who} cancelled {code}</> };
    case "order.priority":
      return { icon: <ArrowUp size={13} weight="bold" />, tone: "bg-high-soft text-high", text: <>{who} set {code} to{prio ?? " normal"}</> };
    case "order.escalated":
      return {
        icon: <Lightning size={13} weight="fill" />,
        tone: d.priority === "URGENT" ? "bg-urgent-soft text-urgent" : "bg-high-soft text-high",
        text: <>{code} auto-escalated to{prio} after waiting</>,
      };
    case "rider.online":
      return { icon: <Power size={13} />, tone: d.isOnline ? "bg-ok-soft text-ok" : "bg-surface-3 text-muted", text: <>{who} went {d.isOnline ? "online" : d.suspended ? "offline (suspended)" : "offline"}</> };
    default:
      return { icon: <Package size={13} />, tone: "bg-surface-3 text-ink-2", text: <>{code} updated</> };
  }
}

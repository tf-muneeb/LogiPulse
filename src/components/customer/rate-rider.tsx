"use client";

import { PencilSimple, Star } from "@phosphor-icons/react";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { Stars, StarPicker } from "@/components/ui/stars";
import { cn } from "@/lib/cn";
import { api } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";
import type { Order } from "@/lib/client/types";
import { STAR_LABEL } from "@/lib/domain";
import { timeAgo } from "@/lib/format";

type RatableOrder = Pick<Order, "id" | "code" | "status" | "rating" | "canRate"> & {
  rider: { name: string } | null;
};

/** True when there is a rider to rate and the parcel has been handed over. */
export const isRatable = (o: RatableOrder) => o.status === "DELIVERED" && !!o.rider;

/**
 * Rate the rider of a delivered order. The same dialog edits an existing rating, because
 * people re-think a tap on a star a minute later.
 */
export function RateRiderDialog({
  order,
  open,
  onOpenChange,
  initialStars,
}: {
  order: RatableOrder;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Pre-selected star, when the dialog was opened by tapping one. */
  initialStars?: number;
}) {
  const [stars, setStars] = useState(initialStars ?? order.rating?.stars ?? 0);
  const [comment, setComment] = useState(order.rating?.comment ?? "");
  const riderName = order.rider?.name ?? "your rider";

  const submit = useAction(
    () => api(`/api/orders/${order.id}/rating`, { method: "POST", json: { stars, comment: comment.trim() || undefined } }),
    {
      success: order.rating ? "Rating updated" : "Thanks for rating your rider",
      onSuccess: () => onOpenChange(false),
    },
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        // Reopening after a cancel should show what is stored, not the half-finished attempt.
        if (!v) {
          setStars(order.rating?.stars ?? 0);
          setComment(order.rating?.comment ?? "");
        }
        onOpenChange(v);
      }}
    >
      <DialogContent
        title={order.rating ? "Update your rating" : `How did ${riderName.split(" ")[0]} do?`}
        description={`Your rating is part of ${riderName.split(" ")[0]}'s average. ${order.code} · delivered`}
      >
        <form
          className="space-y-5 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (stars >= 1) submit.mutate(undefined);
          }}
        >
          <div className="flex items-center gap-3 rounded-[12px] bg-surface-2 px-3.5 py-3">
            <Avatar name={riderName} size={38} />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-medium text-ink">{riderName}</p>
              <p className="text-xs text-muted">Delivered your parcel</p>
            </div>
          </div>

          <div className="py-2">
            <StarPicker value={stars} onChange={setStars} disabled={submit.isPending} />
          </div>

          <Field label="Anything to add?" htmlFor={`comment-${order.id}`} hint="Optional. Only operations and your rider see this.">
            <Textarea
              id={`comment-${order.id}`}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={400}
              placeholder={stars >= 4 ? "Quick and careful with the parcel" : "What could have gone better?"}
            />
          </Field>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Not now
            </Button>
            <Button type="submit" variant="accent" disabled={stars < 1} loading={submit.isPending}>
              {order.rating ? "Update rating" : "Submit rating"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The rating control as it appears in a list: a prompt while unrated, the stars once rated
 * (clicking them reopens the dialog to edit).
 */
export function RateRiderButton({ order, className, size = "sm" }: { order: RatableOrder; className?: string; size?: "sm" | "md" }) {
  const [open, setOpen] = useState(false);
  if (!isRatable(order)) return null;
  return (
    <>
      {order.rating ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={`You rated ${order.rating.stars}/5${order.rating.comment ? ` — “${order.rating.comment}”` : ""}. Click to change.`}
          className={cn("group inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[11.5px] text-muted transition-colors hover:border-line-strong hover:text-ink", className)}
        >
          <Stars value={order.rating.stars} size={11} />
          <span className="hidden sm:inline">{STAR_LABEL[order.rating.stars]}</span>
          <PencilSimple size={11} className="text-faint group-hover:text-ink" />
        </button>
      ) : (
        <Button size={size} variant="secondary" className={className} onClick={() => setOpen(true)}>
          <Star size={14} weight="fill" className="text-high" /> Rate rider
        </Button>
      )}
      <RateRiderDialog order={order} open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Full-width prompt on the order screen itself, where there is room to explain. */
export function RateRiderCard({ order }: { order: RatableOrder & { timestamps: { delivered: string | null } } }) {
  const [open, setOpen] = useState(false);
  const [seed, setSeed] = useState(0);
  if (!isRatable(order)) return null;
  const riderName = order.rider!.name;
  return (
    <section className="panel p-5">
      {order.rating ? (
        <>
          <p className="text-xs text-muted">Your rating</p>
          <div className="mt-2 flex items-center gap-3">
            <Stars value={order.rating.stars} size={18} />
            <span className="text-[14px] font-medium text-ink">{STAR_LABEL[order.rating.stars]}</span>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setOpen(true)}>
              <PencilSimple size={14} /> Change
            </Button>
          </div>
          {order.rating.comment && <p className="mt-2 text-[13px] text-ink-2">“{order.rating.comment}”</p>}
          <p className="mt-2 text-[11.5px] text-faint">Counted towards {riderName.split(" ")[0]}&apos;s average {timeAgo(order.rating.at ?? order.timestamps.delivered ?? new Date().toISOString())}</p>
        </>
      ) : (
        <>
          <p className="text-[15px] font-semibold text-ink">Rate {riderName.split(" ")[0]}</p>
          <p className="mt-1 text-[13px] text-muted">Ratings decide which riders keep getting urgent jobs. It takes one tap.</p>
          <div className="mt-4">
            <StarPicker
              value={seed}
              onChange={(v) => {
                setSeed(v);
                setOpen(true);
              }}
              size={28}
              name={`quick-${order.id}`}
            />
          </div>
          <Button variant="accent" className="mt-4 w-full" onClick={() => setOpen(true)}>
            <Star size={15} weight="fill" /> Rate this delivery
          </Button>
        </>
      )}
      {/* Remounted per pre-selected star so the dialog opens on the one that was tapped. */}
      <RateRiderDialog key={seed} order={order} open={open} onOpenChange={setOpen} initialStars={seed || undefined} />
    </section>
  );
}

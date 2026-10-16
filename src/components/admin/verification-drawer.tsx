"use client";

import { ArrowSquareOut, CheckCircle, Clock, IdentificationCard, Prohibit, Warning, XCircle } from "@phosphor-icons/react";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { api } from "@/lib/client/api";
import { useAction, useRiderVerification } from "@/lib/client/hooks";
import { PROFILE_FIELD_LABEL, VERIFICATION_LABEL, docLabel, type DriverProfile, type VerificationStatus } from "@/lib/domain";
import { timeAgo } from "@/lib/format";

const BADGE: Record<VerificationStatus, "neutral" | "info" | "ok" | "urgent"> = {
  unverified: "neutral",
  pending: "info",
  verified: "ok",
  rejected: "urgent",
};

/** Status chip used in the riders table. Suspension outranks the document state. */
export function VerificationBadge({
  status,
  submittedAt,
  suspended,
}: {
  status: VerificationStatus;
  submittedAt?: string | null;
  suspended?: boolean;
}) {
  if (suspended) {
    return (
      <Badge tone="urgent">
        <Prohibit size={11} /> Suspended
      </Badge>
    );
  }
  const Icon = status === "verified" ? CheckCircle : status === "pending" ? Clock : status === "rejected" ? XCircle : IdentificationCard;
  return (
    <Badge tone={BADGE[status]}>
      <Icon size={11} weight={status === "verified" ? "fill" : "regular"} />
      {VERIFICATION_LABEL[status]}
      {status === "pending" && submittedAt && <span className="opacity-70">· {timeAgo(submittedAt)}</span>}
    </Badge>
  );
}

/**
 * Operations reviews one driver's application: the details they typed, the documents they
 * uploaded, and what is missing. A rejection must carry a reason, because that reason is the
 * only thing the driver sees on their side.
 */
export function VerificationDrawer({ riderId, onOpenChange }: { riderId: string | null; onOpenChange: (open: boolean) => void }) {
  const { data, isLoading } = useRiderVerification(riderId);
  const [note, setNote] = useState("");
  const [zoom, setZoom] = useState<{ url: string; label: string } | null>(null);
  const [mode, setMode] = useState<"idle" | "rejecting">("idle");

  const review = useAction(
    (v: { status: "verified" | "rejected"; note?: string }) => api(`/api/admin/riders/${riderId}/verification`, { method: "PATCH", json: v }),
    {
      success: (_r, v) =>
        v.status === "verified" ? "Driver approved. They can go online now." : "Application rejected. The driver has been notified with your reason.",
      onSuccess: () => {
        setNote("");
        setMode("idle");
        onOpenChange(false);
      },
    },
  );

  const blockers = data ? [...data.missingFieldLabels, ...data.missingDocs.map(docLabel)] : [];

  return (
    <Dialog
      open={!!riderId}
      onOpenChange={(v) => {
        if (!v) {
          setNote("");
          setMode("idle");
          setZoom(null);
        }
        onOpenChange(v);
      }}
    >
      <DialogContent
        side="right"
        title={data ? `${data.rider.name}'s application` : "Driver application"}
        description={data ? `${data.rider.email}${data.rider.phone ? ` · ${data.rider.phone}` : ""}` : "Identity, licence and vehicle check"}
      >
        {isLoading || !data ? (
          <div className="space-y-4 p-5">
            <Skeleton className="h-16 rounded-[12px]" />
            <Skeleton className="h-32 rounded-[12px]" />
            <Skeleton className="h-40 rounded-[12px]" />
          </div>
        ) : (
          <div className="space-y-5 p-5">
            <div className="flex items-center gap-3 rounded-[12px] bg-surface-2 p-3.5">
              <Avatar name={data.rider.name} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-ink">{data.profile.legalName || data.rider.name}</p>
                <p className="truncate text-xs text-muted">
                  {data.rider.submittedAt ? `Submitted ${timeAgo(data.rider.submittedAt)}` : "Not submitted yet"}
                </p>
              </div>
              <VerificationBadge status={data.rider.status} submittedAt={data.rider.submittedAt} suspended={data.rider.accountStatus !== "active"} />
            </div>

            {data.rider.status === "rejected" && data.rider.note && (
              <p className="rounded-[10px] border border-urgent-line bg-urgent-soft px-3 py-2 text-[12.5px] text-urgent">
                Previously rejected: {data.rider.note}
              </p>
            )}
            {data.licenseExpired && (
              <p className="flex items-start gap-2 rounded-[10px] border border-urgent-line bg-urgent-soft px-3 py-2 text-[12.5px] text-urgent">
                <Warning size={14} className="mt-px shrink-0" /> This driver&apos;s licence has expired. They can&apos;t be approved until it&apos;s renewed.
              </p>
            )}
            {!data.licenseExpired && data.licenseExpiringSoon && (
              <p className="flex items-start gap-2 rounded-[10px] border border-high-line bg-high-soft px-3 py-2 text-[12.5px] text-high">
                <Warning size={14} className="mt-px shrink-0" /> Licence expires on {data.profile.licenseExpiry}.
              </p>
            )}
            {blockers.length > 0 && (
              <p className="flex items-start gap-2 rounded-[10px] border border-high-line bg-high-soft px-3 py-2 text-[12.5px] text-high">
                <Warning size={14} className="mt-px shrink-0" />
                Incomplete: {blockers.join(", ")}.
              </p>
            )}

            <section>
              <h3 className="mb-2 text-[13px] font-semibold text-ink">Submitted details</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-[12px] border border-line p-3.5 text-[12.5px]">
                {(Object.keys(PROFILE_FIELD_LABEL) as (keyof DriverProfile)[]).map((f) => (
                  <div key={f} className={f === "legalName" ? "col-span-2" : undefined}>
                    <dt className="text-[11px] text-muted">{PROFILE_FIELD_LABEL[f]}</dt>
                    <dd className={cn("mt-0.5 truncate", data.profile[f] ? "text-ink" : "text-faint italic")}>
                      {data.profile[f] != null && data.profile[f] !== "" ? String(data.profile[f]) : "Not provided"}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section>
              <h3 className="mb-2 text-[13px] font-semibold text-ink">Documents</h3>
              <div className="space-y-3">
                {data.documents.map((d) => (
                  <figure key={d.kind} className="overflow-hidden rounded-[12px] border border-line">
                    <button type="button" onClick={() => setZoom({ url: d.url, label: d.label })} className="block w-full" title="Open full size">
                      {/* eslint-disable-next-line @next/next/no-img-element -- streamed by our own admin-only route */}
                      <img src={d.url} alt={`${d.label} submitted by ${data.rider.name}`} className="aspect-[16/10] w-full bg-surface-2 object-cover" loading="lazy" />
                    </button>
                    <figcaption className="flex items-center gap-2 border-t border-line px-3 py-2 text-[12px]">
                      <span className="min-w-0 flex-1 truncate font-medium text-ink">{d.label}</span>
                      <span className="shrink-0 text-faint">
                        {Math.round(d.bytes / 1024)} KB · {timeAgo(d.uploadedAt)}
                      </span>
                      <ArrowSquareOut size={13} className="shrink-0 text-faint" />
                    </figcaption>
                  </figure>
                ))}
                {data.documents.length === 0 && <p className="py-6 text-center text-[13px] text-muted">No documents uploaded yet.</p>}
              </div>
            </section>

            {mode === "rejecting" && (
              <Field label="Why is this rejected?" htmlFor="reject-note" hint="The driver sees this text and corrects their application from it.">
                <Textarea
                  id="reject-note"
                  autoFocus
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={300}
                  placeholder="The number plate isn't readable in the vehicle photo. Please retake it in daylight."
                />
              </Field>
            )}

            <div className={cn("flex gap-2 border-t border-line pt-4", mode === "rejecting" && "flex-col-reverse sm:flex-row")}>
              {mode === "rejecting" ? (
                <>
                  <Button variant="ghost" className="flex-1" onClick={() => setMode("idle")}>
                    Back
                  </Button>
                  <Button variant="danger" className="flex-1" disabled={!note.trim()} loading={review.isPending} onClick={() => review.mutate({ status: "rejected", note: note.trim() })}>
                    <XCircle size={15} /> Confirm rejection
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="ghost" className="flex-1 text-urgent" disabled={data.rider.status === "rejected"} onClick={() => setMode("rejecting")}>
                    <XCircle size={15} /> Reject
                  </Button>
                  <Button
                    variant="accent"
                    className="flex-1"
                    disabled={blockers.length > 0 || data.licenseExpired || data.rider.status === "verified"}
                    loading={review.isPending}
                    onClick={() => review.mutate({ status: "verified" })}
                  >
                    <CheckCircle size={15} weight="fill" /> {data.rider.status === "verified" ? "Already approved" : "Approve driver"}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </DialogContent>

      <Dialog open={!!zoom} onOpenChange={(v) => !v && setZoom(null)}>
        <DialogContent title={zoom?.label ?? "Document"} description="Full size">
          {/* eslint-disable-next-line @next/next/no-img-element -- streamed by our own admin-only route */}
          {zoom && <img src={zoom.url} alt={`${zoom.label}, full size`} className="max-h-[70dvh] w-full bg-surface-2 object-contain" />}
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}

"use client";

import {
  ArrowRight,
  CheckCircle,
  Clock,
  FloppyDisk,
  IdentificationCard,
  Info,
  Trash,
  UploadSimple,
  User,
  Van,
  Warning,
  XCircle,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { api, errorMessage } from "@/lib/client/api";
import { qk, useMe, useVerification } from "@/lib/client/hooks";
import { fileToDataUrl } from "@/lib/client/image";
import type { Verification } from "@/lib/client/types";
import {
  CNIC_PATTERN,
  OPTIONAL_DOCS,
  VEHICLE_YEAR_MIN,
  VERIFICATION_LABEL,
  docHint,
  docLabel,
  licenseExpired,
  vehicleYearMax,
  type DocumentKind,
  type DriverProfile,
  type VerificationStatus,
} from "@/lib/domain";
import { timeAgo } from "@/lib/format";

const TONE: Record<VerificationStatus, { badge: "neutral" | "info" | "ok" | "urgent"; icon: typeof CheckCircle; panel: string }> = {
  unverified: { badge: "neutral", icon: IdentificationCard, panel: "border-line-strong bg-surface-2 text-ink" },
  pending: { badge: "info", icon: Clock, panel: "border-info/30 bg-info-soft text-info" },
  verified: { badge: "ok", icon: CheckCircle, panel: "border-transparent bg-ok-soft text-ok" },
  rejected: { badge: "urgent", icon: XCircle, panel: "border-urgent-line bg-urgent-soft text-urgent" },
};

const HEADLINE: Record<VerificationStatus, string> = {
  unverified: "Create your driver profile",
  pending: "Your application is with operations",
  verified: "You're approved and cleared to drive",
  rejected: "Operations couldn't approve your application",
};

const BODY: Record<VerificationStatus, string> = {
  unverified:
    "LogiPulse verifies every driver's identity, licence and vehicle before they can carry a customer's parcel. Fill this in once — your progress is saved as you go.",
  pending: "We usually review within a few minutes during working hours. You'll be notified here and by email the moment it's decided.",
  verified: "You can go online, accept deliveries and get paid. Your documents stay on file with operations and are never shown to customers.",
  rejected: "Read the note below, correct what it mentions, and submit again.",
};

type FormState = Record<keyof DriverProfile, string>;

const toForm = (p: DriverProfile): FormState => ({
  legalName: p.legalName ?? "",
  phone: p.phone ?? "",
  cnicNumber: p.cnicNumber ?? "",
  licenseNumber: p.licenseNumber ?? "",
  licenseExpiry: p.licenseExpiry ?? "",
  vehicle: p.vehicle ?? "bike",
  vehicleMake: p.vehicleMake ?? "",
  vehicleModel: p.vehicleModel ?? "",
  vehicleColor: p.vehicleColor ?? "",
  vehicleYear: p.vehicleYear ? String(p.vehicleYear) : "",
  plate: p.plate ?? "",
});

/** Client-side mirror of the server rules, so mistakes surface before a round trip. */
function validate(f: FormState): Partial<Record<keyof DriverProfile, string>> {
  const e: Partial<Record<keyof DriverProfile, string>> = {};
  if (f.legalName.trim().length < 3) e.legalName = "Enter your full name as printed on your CNIC";
  if (!/^\+?[0-9\s-]{10,16}$/.test(f.phone.trim())) e.phone = "Enter a valid phone number";
  if (!CNIC_PATTERN.test(f.cnicNumber.trim())) e.cnicNumber = "Format: 00000-0000000-0";
  if (f.licenseNumber.trim().length < 4) e.licenseNumber = "Enter your licence number";
  if (!f.licenseExpiry) e.licenseExpiry = "Pick the expiry date printed on your licence";
  else if (licenseExpired(f.licenseExpiry)) e.licenseExpiry = "This licence has already expired";
  if (f.vehicleMake.trim().length < 2) e.vehicleMake = "e.g. Honda";
  if (f.vehicleModel.trim().length < 1) e.vehicleModel = "e.g. CD 70";
  if (f.vehicleColor.trim().length < 2) e.vehicleColor = "e.g. Red";
  const year = Number(f.vehicleYear);
  if (!f.vehicleYear || !Number.isFinite(year) || year < VEHICLE_YEAR_MIN || year > vehicleYearMax()) {
    e.vehicleYear = `Between ${VEHICLE_YEAR_MIN} and ${vehicleYearMax()}`;
  }
  if (f.plate.trim().length < 3) e.plate = "Enter the number plate";
  return e;
}

export function RiderVerification() {
  const { data: me } = useMe();
  const { data: v, isLoading } = useVerification();
  const qc = useQueryClient();
  const [form, setForm] = useState<FormState | null>(null);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [submitting, setSubmitting] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Seed the form from the server exactly once; later server answers must not clobber typing.
  const seeded = useRef(false);
  useEffect(() => {
    if (v && !seeded.current) {
      seeded.current = true;
      setForm(toForm(v.profile));
    }
  }, [v]);

  const applyState = useCallback(
    (next: Verification) => {
      qc.setQueryData(qk.verification, next);
      void qc.invalidateQueries({ queryKey: qk.me });
    },
    [qc],
  );

  /** Autosave: the form is long, and losing it to a dropped connection is how people give up. */
  const scheduleSave = useCallback(
    (next: FormState) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        setSaveState("saving");
        try {
          const r = await api<{ verification: Verification }>("/api/rider/verification/profile", {
            method: "PATCH",
            json: { ...next, vehicleYear: next.vehicleYear === "" ? "" : Number(next.vehicleYear) },
          });
          applyState(r.verification);
          setSaveState("saved");
        } catch {
          // A failed autosave is not worth a toast on every keystroke; the banner says it.
          setSaveState("error");
        }
      }, 900);
    },
    [applyState],
  );

  useEffect(() => () => void (saveTimer.current && clearTimeout(saveTimer.current)), []);

  if (isLoading || !v || !form || !me) {
    return (
      <div className="mx-auto w-full max-w-[920px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="mt-6 h-32 rounded-[14px]" />
        <Skeleton className="mt-5 h-64 rounded-[14px]" />
        <Skeleton className="mt-5 h-64 rounded-[14px]" />
      </div>
    );
  }

  const locked = v.status === "verified" || v.accountStatus !== "active";
  const tone = TONE[v.status];
  const StatusIcon = tone.icon;
  const errors = validate(form);
  const errorFor = (k: keyof DriverProfile) => ((showAllErrors || touched.has(k)) && errors[k]) || undefined;
  const set = (k: keyof DriverProfile) => (value: string) => {
    const next = { ...form, [k]: value };
    setForm(next);
    setSaveState("idle");
    if (!locked) scheduleSave(next);
  };
  const blur = (k: keyof DriverProfile) => () => setTouched((t) => new Set(t).add(k));

  const uploadedKinds = new Set(v.documents.map((d) => d.kind));
  const docsDone = v.required.filter((k) => uploadedKinds.has(k)).length;
  const fieldsDone = Object.keys(form).length - Object.keys(errors).length;
  const totalSteps = Object.keys(form).length + v.required.length;
  const done = fieldsDone + docsDone;
  const ready = Object.keys(errors).length === 0 && v.missingDocs.length === 0;

  const submit = async () => {
    setShowAllErrors(true);
    if (!ready) {
      toast.error("Some details are still missing", { description: "The sections below show what's left." });
      document.querySelector("[data-invalid='true']")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSubmitting(true);
    try {
      // Flush any pending autosave first, so the server validates what is on screen.
      if (saveTimer.current) clearTimeout(saveTimer.current);
      await api("/api/rider/verification/profile", {
        method: "PATCH",
        json: { ...form, vehicleYear: Number(form.vehicleYear) },
      });
      const r = await api<{ verification: Verification }>("/api/rider/verification/submit", { method: "POST" });
      applyState(r.verification);
      toast.success("Application submitted", { description: "Operations will review your documents shortly." });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[920px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Driver profile"
        description="Identity, licence and vehicle check. Required once, before your first delivery."
        actions={<Badge tone={tone.badge}>{VERIFICATION_LABEL[v.status]}</Badge>}
      />

      <section className={cn("mt-6 flex flex-col gap-4 rounded-[14px] border p-5 sm:flex-row sm:items-center", tone.panel)}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface/70">
          <StatusIcon size={22} weight="fill" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">{HEADLINE[v.status]}</p>
          <p className="mt-1 text-[13px] leading-relaxed opacity-90">{BODY[v.status]}</p>
          {v.status === "rejected" && v.note && (
            <p className="mt-3 rounded-[10px] bg-surface px-3 py-2 text-[13px] text-ink">
              <span className="font-medium">Reason from operations: </span>
              {v.note}
            </p>
          )}
          {v.status === "pending" && v.submittedAt && <p className="mt-2 text-[11.5px] opacity-80">Submitted {timeAgo(v.submittedAt)}</p>}
          {v.status === "verified" && v.reviewedAt && <p className="mt-2 text-[11.5px] opacity-80">Approved {timeAgo(v.reviewedAt)}</p>}
          {v.accountStatus !== "active" && <p className="mt-2 text-[12.5px] font-medium">This account is suspended. Contact LogiPulse operations.</p>}
        </div>
        {v.status === "verified" && (
          <Link href="/rider">
            <Button variant="secondary">
              Find deliveries <ArrowRight size={15} />
            </Button>
          </Link>
        )}
      </section>

      {v.licenseExpired && (
        <p className="mt-4 flex items-center gap-2 rounded-[12px] border border-urgent-line bg-urgent-soft px-4 py-3 text-[13px] text-urgent">
          <Warning size={16} /> Your driving licence has expired. Upload a renewed licence to keep driving.
        </p>
      )}
      {!v.licenseExpired && v.licenseExpiringSoon && (
        <p className="mt-4 flex items-center gap-2 rounded-[12px] border border-high-line bg-high-soft px-4 py-3 text-[13px] text-high">
          <Warning size={16} /> Your licence expires on {v.profile.licenseExpiry}. Renew it before then to avoid interruption.
        </p>
      )}

      {!locked && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="h-1.5 min-w-[160px] flex-1 overflow-hidden rounded-full bg-surface-3">
            <motion.span
              className="block h-full rounded-full bg-ink"
              initial={false}
              animate={{ width: `${Math.round((done / totalSteps) * 100)}%` }}
              transition={{ type: "spring", stiffness: 220, damping: 30 }}
            />
          </div>
          <p className="font-mono text-[12.5px] text-muted tnum">{Math.round((done / totalSteps) * 100)}% complete</p>
          <SaveIndicator state={saveState} />
        </div>
      )}

      <Section icon={User} title="Personal details" subtitle="Must match your CNIC exactly.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full legal name" htmlFor="legalName" error={errorFor("legalName")} className="sm:col-span-2">
            <Input id="legalName" value={form.legalName} disabled={locked} autoComplete="name" onChange={(e) => set("legalName")(e.target.value)} onBlur={blur("legalName")} aria-invalid={!!errorFor("legalName")} data-invalid={!!errorFor("legalName")} />
          </Field>
          <Field label="Phone number" htmlFor="phone" error={errorFor("phone")} hint="Customers call this number.">
            <Input id="phone" value={form.phone} disabled={locked} inputMode="tel" autoComplete="tel" placeholder="+92 3xx xxxxxxx" onChange={(e) => set("phone")(e.target.value)} onBlur={blur("phone")} aria-invalid={!!errorFor("phone")} data-invalid={!!errorFor("phone")} />
          </Field>
          <Field label="CNIC number" htmlFor="cnicNumber" error={errorFor("cnicNumber")} hint="As printed: 00000-0000000-0">
            <Input
              id="cnicNumber"
              value={form.cnicNumber}
              disabled={locked}
              inputMode="numeric"
              placeholder="42101-1234567-8"
              // Dashes are inserted as they type, so the stored value always matches the card.
              onChange={(e) => set("cnicNumber")(formatCnic(e.target.value))}
              onBlur={blur("cnicNumber")}
              aria-invalid={!!errorFor("cnicNumber")}
              data-invalid={!!errorFor("cnicNumber")}
            />
          </Field>
        </div>
        <DocumentGrid kinds={["profile_photo", "nic_front", "nic_back"]} v={v} locked={locked} onChange={applyState} />
      </Section>

      <Section icon={IdentificationCard} title="Driving licence" subtitle="A valid licence is required for every vehicle type.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Licence number" htmlFor="licenseNumber" error={errorFor("licenseNumber")}>
            <Input id="licenseNumber" value={form.licenseNumber} disabled={locked} onChange={(e) => set("licenseNumber")(e.target.value.toUpperCase())} onBlur={blur("licenseNumber")} aria-invalid={!!errorFor("licenseNumber")} data-invalid={!!errorFor("licenseNumber")} />
          </Field>
          <Field label="Expiry date" htmlFor="licenseExpiry" error={errorFor("licenseExpiry")}>
            <Input id="licenseExpiry" type="date" value={form.licenseExpiry} disabled={locked} min={new Date().toISOString().slice(0, 10)} onChange={(e) => set("licenseExpiry")(e.target.value)} onBlur={blur("licenseExpiry")} aria-invalid={!!errorFor("licenseExpiry")} data-invalid={!!errorFor("licenseExpiry")} />
          </Field>
        </div>
        <DocumentGrid kinds={["license_front", "license_back"]} v={v} locked={locked} onChange={applyState} />
      </Section>

      <Section icon={Van} title="Vehicle" subtitle="The vehicle you'll use for deliveries.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vehicle type" htmlFor="vehicle">
            <select
              id="vehicle"
              value={form.vehicle}
              disabled={locked}
              onChange={(e) => set("vehicle")(e.target.value)}
              className="h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm text-ink shadow-sm outline-none transition-[border-color,box-shadow] hover:border-line-strong focus:border-ink/40 focus:shadow-[var(--ring)]"
            >
              <option value="bike">Motorcycle</option>
              <option value="car">Car</option>
              <option value="van">Van</option>
            </select>
          </Field>
          <Field label="Number plate" htmlFor="plate" error={errorFor("plate")}>
            <Input id="plate" value={form.plate} disabled={locked} placeholder="KHI-1234" onChange={(e) => set("plate")(e.target.value.toUpperCase())} onBlur={blur("plate")} aria-invalid={!!errorFor("plate")} data-invalid={!!errorFor("plate")} />
          </Field>
          <Field label="Make" htmlFor="vehicleMake" error={errorFor("vehicleMake")}>
            <Input id="vehicleMake" value={form.vehicleMake} disabled={locked} placeholder="Honda" onChange={(e) => set("vehicleMake")(e.target.value)} onBlur={blur("vehicleMake")} aria-invalid={!!errorFor("vehicleMake")} data-invalid={!!errorFor("vehicleMake")} />
          </Field>
          <Field label="Model" htmlFor="vehicleModel" error={errorFor("vehicleModel")}>
            <Input id="vehicleModel" value={form.vehicleModel} disabled={locked} placeholder="CD 70" onChange={(e) => set("vehicleModel")(e.target.value)} onBlur={blur("vehicleModel")} aria-invalid={!!errorFor("vehicleModel")} data-invalid={!!errorFor("vehicleModel")} />
          </Field>
          <Field label="Colour" htmlFor="vehicleColor" error={errorFor("vehicleColor")}>
            <Input id="vehicleColor" value={form.vehicleColor} disabled={locked} placeholder="Red" onChange={(e) => set("vehicleColor")(e.target.value)} onBlur={blur("vehicleColor")} aria-invalid={!!errorFor("vehicleColor")} data-invalid={!!errorFor("vehicleColor")} />
          </Field>
          <Field label="Manufacturing year" htmlFor="vehicleYear" error={errorFor("vehicleYear")}>
            <Input id="vehicleYear" value={form.vehicleYear} disabled={locked} inputMode="numeric" placeholder="2019" maxLength={4} onChange={(e) => set("vehicleYear")(e.target.value.replace(/\D/g, ""))} onBlur={blur("vehicleYear")} aria-invalid={!!errorFor("vehicleYear")} data-invalid={!!errorFor("vehicleYear")} />
          </Field>
        </div>
        <DocumentGrid kinds={["vehicle_photo", "vehicle_registration", "selfie"]} v={v} locked={locked} onChange={applyState} />
      </Section>

      <div className="mt-5 flex items-start gap-2.5 rounded-[12px] border border-line bg-surface-2 px-4 py-3 text-[12.5px] text-muted">
        <Info size={16} className="mt-px shrink-0" />
        <p>
          Documents are stored privately for the fleet check and are visible only to LogiPulse operations — never to customers, who see your name,
          photo, vehicle and rating.{" "}
          <Link href="/privacy" className="underline hover:text-ink">
            Privacy
          </Link>
        </p>
      </div>

      {!locked && (
        <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] mt-6 flex flex-col gap-3 rounded-[14px] border border-line bg-surface/95 p-4 shadow-lg backdrop-blur sm:flex-row sm:items-center lg:bottom-4">
          <div className="min-w-0 flex-1 text-[13px]">
            {v.status === "pending" ? (
              <p className="text-muted">Under review. Replacing a photo puts your application back in the queue.</p>
            ) : ready ? (
              <p className="text-ok">Everything&apos;s filled in. Submit when you&apos;re ready.</p>
            ) : (
              <p className="text-muted">
                Still needed:{" "}
                <span className="text-ink">
                  {[...Object.keys(errors).map((k) => FIELD_SHORT[k as keyof DriverProfile]), ...v.missingDocs.map((k) => docLabel(k).toLowerCase())]
                    .slice(0, 4)
                    .join(", ")}
                  {Object.keys(errors).length + v.missingDocs.length > 4 && ` and ${Object.keys(errors).length + v.missingDocs.length - 4} more`}
                </span>
              </p>
            )}
          </div>
          <Button variant="accent" size="lg" loading={submitting} disabled={v.status === "pending"} onClick={submit}>
            {v.status === "pending" ? "Awaiting review" : v.status === "rejected" ? "Resubmit application" : "Submit for verification"}
          </Button>
        </div>
      )}
    </div>
  );
}

const FIELD_SHORT: Record<keyof DriverProfile, string> = {
  legalName: "full name",
  phone: "phone",
  cnicNumber: "CNIC number",
  licenseNumber: "licence number",
  licenseExpiry: "licence expiry",
  vehicle: "vehicle type",
  vehicleMake: "make",
  vehicleModel: "model",
  vehicleColor: "colour",
  vehicleYear: "year",
  plate: "number plate",
};

/** 4210112345678 → 42101-1234567-8 while typing. */
function formatCnic(raw: string) {
  const d = raw.replace(/\D/g, "").slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
}

function SaveIndicator({ state }: { state: "idle" | "saving" | "saved" | "error" }) {
  if (state === "idle") return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[12px]",
        state === "error" ? "text-urgent" : state === "saved" ? "text-ok" : "text-muted",
      )}
      role="status"
    >
      {state === "saving" ? <Spinner className="h-3 w-3" /> : state === "saved" ? <FloppyDisk size={13} weight="fill" /> : <Warning size={13} />}
      {state === "saving" ? "Saving" : state === "saved" ? "Progress saved" : "Couldn't save — check your connection"}
    </span>
  );
}

function Section({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon: typeof User;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel mt-5 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-surface-3 text-ink">
          <Icon size={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">{subtitle}</p>
        </div>
      </div>
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  );
}

function DocumentGrid({
  kinds,
  v,
  locked,
  onChange,
}: {
  kinds: DocumentKind[];
  v: Verification;
  locked: boolean;
  onChange: (next: Verification) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {kinds.map((kind) => (
        <DocumentCard key={kind} kind={kind} doc={v.documents.find((d) => d.kind === kind)} locked={locked} onChange={onChange} />
      ))}
    </div>
  );
}

function DocumentCard({
  kind,
  doc,
  locked,
  onChange,
}: {
  kind: DocumentKind;
  doc?: Verification["documents"][number];
  locked: boolean;
  onChange: (next: Verification) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Cache-busting key so a replaced image is re-fetched rather than shown from cache.
  const [version, setVersion] = useState(0);
  const optional = OPTIONAL_DOCS.includes(kind);

  const pick = async (file?: File | null) => {
    if (!file) return;
    setError(null);
    setBusy("upload");
    setProgress(15);
    try {
      const dataUrl = await fileToDataUrl(file);
      setProgress(55);
      const r = await api<{ verification: Verification }>("/api/rider/verification/documents", { method: "PUT", json: { kind, dataUrl } });
      setProgress(100);
      onChange(r.verification);
      setVersion((n) => n + 1);
      toast.success(`${docLabel(kind)} uploaded`);
    } catch (e) {
      const msg = errorMessage(e);
      setError(msg);
      toast.error(`Couldn't upload your ${docLabel(kind).toLowerCase()}`, { description: msg });
    } finally {
      setBusy(null);
      setProgress(0);
      if (input.current) input.current.value = "";
    }
  };

  const remove = async () => {
    setBusy("remove");
    try {
      const r = await api<{ verification: Verification }>(`/api/rider/verification/documents?kind=${kind}`, { method: "DELETE" });
      onChange(r.verification);
      toast(`${docLabel(kind)} removed`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={cn("overflow-hidden rounded-[12px] border", error ? "border-urgent-line" : doc ? "border-line" : "border-dashed border-line-strong")} data-invalid={!doc && !optional}>
      <div className="flex items-start justify-between gap-2 px-3 pt-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
            {doc ? <CheckCircle size={14} weight="fill" className="text-ok" /> : <Warning size={14} className="text-faint" />}
            <span className="truncate">{docLabel(kind)}</span>
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{docHint(kind)}</p>
        </div>
        {optional && <Badge tone="neutral">Optional</Badge>}
      </div>

      <div className="relative mt-2.5 aspect-[16/10] overflow-hidden border-y border-line bg-surface-2">
        {doc ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by our own authorized route, not an optimisable asset
          <img src={`${doc.url}?v=${version}`} alt={`${docLabel(kind)} you uploaded`} className="h-full w-full object-cover" />
        ) : (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={locked || !!busy}
            className="hairline-grid flex h-full w-full flex-col items-center justify-center gap-1.5 text-muted transition-colors hover:bg-surface-3 disabled:cursor-not-allowed"
          >
            <UploadSimple size={20} />
            <span className="text-[11.5px]">Take a photo or choose a file</span>
          </button>
        )}
        {busy && (
          <div className="absolute inset-0 grid place-items-center gap-2 bg-surface/80 backdrop-blur-sm">
            <Spinner />
            {busy === "upload" && (
              <span className="absolute inset-x-6 bottom-5 h-1 overflow-hidden rounded-full bg-surface-3">
                <motion.span className="block h-full rounded-full bg-accent-strong" initial={{ width: 0 }} animate={{ width: `${progress}%` }} transition={{ ease: "easeOut", duration: 0.4 }} />
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 px-3 py-2.5">
        <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" aria-label={`Upload ${docLabel(kind)}`} onChange={(e) => void pick(e.target.files?.[0])} />
        {error ? (
          <p className="min-w-0 flex-1 text-[11px] text-urgent">{error}</p>
        ) : (
          <p className="min-w-0 flex-1 truncate text-[11px] text-faint">{doc ? `${Math.round(doc.bytes / 1024)} KB · ${timeAgo(doc.uploadedAt)}` : "JPG or PNG"}</p>
        )}
        {!locked && (
          <>
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => input.current?.click()}>
              {doc ? "Replace" : "Upload"}
            </Button>
            {doc && (
              <Button size="sm" variant="ghost" className="text-urgent" aria-label={`Remove ${docLabel(kind)}`} loading={busy === "remove"} onClick={remove}>
                <Trash size={13} />
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

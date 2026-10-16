"use client";

import { ArrowsDownUp, ArrowUp, Clock, Envelope, Lightning, Package, Path, Cube, TrendUp } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { LiveMap, type MapMarker } from "@/components/map/live-map";
import { PlaceInput, type Place } from "@/components/orders/place-input";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { ApiClientError, api, errorMessage } from "@/lib/client/api";
import { useAction, useMe, useRoute } from "@/lib/client/hooks";
import type { Quote } from "@/lib/client/types";
import { PICKUP_SLA_MIN, type PackageSize, type Priority } from "@/lib/domain";
import { pkr } from "@/lib/format";
import { formatKm } from "@/lib/geo";

const SIZES: { value: PackageSize; title: string; body: string; icon: typeof Envelope; max: number }[] = [
  { value: "S", title: "Small", body: "Documents, keys, up to 2 kg", icon: Envelope, max: 2 },
  { value: "M", title: "Medium", body: "Shoebox size, up to 8 kg", icon: Package, max: 8 },
  { value: "L", title: "Large", body: "Bulky items, up to 25 kg", icon: Cube, max: 25 },
];

const SPEEDS: { value: Priority; title: string; body: string; icon?: typeof Lightning }[] = [
  { value: "NORMAL", title: "Normal", body: "Best price" },
  { value: "HIGH", title: "High", body: "Riders see it first", icon: ArrowUp },
  { value: "URGENT", title: "Urgent", body: "Top of every rider's list", icon: Lightning },
];

export function BookingForm() {
  const router = useRouter();
  const { data: me } = useMe();
  const [pickup, setPickup] = useState<Place | null>(null);
  const [drop, setDrop] = useState<Place | null>(null);
  const [size, setSize] = useState<PackageSize>("S");
  const [weight, setWeight] = useState("1");
  const [priority, setPriority] = useState<Priority>("NORMAL");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  // One key per booking attempt: a double tap or retry can never create two orders.
  const idempotency = useRef<string | null>(null);

  const ready = !!pickup && !!drop;
  const { data: quote, isFetching: quoting, error: quoteError } = useQuery({
    queryKey: ["quote", pickup?.lat, pickup?.lng, drop?.lat, drop?.lng, size, priority],
    queryFn: () => api<Quote>("/api/quote", { method: "POST", json: { pickup, drop, packageSize: size, priority } }),
    enabled: ready,
    staleTime: 15_000,
    retry: false,
  });
  const { data: route } = useRoute(pickup, drop);

  const markers = useMemo<MapMarker[]>(() => {
    const m: MapMarker[] = [];
    if (pickup) m.push({ id: "pickup", kind: "pickup", lat: pickup.lat, lng: pickup.lng, label: "Pickup" });
    if (drop) m.push({ id: "drop", kind: "drop", lat: drop.lat, lng: drop.lng, label: "Drop-off" });
    return m;
  }, [pickup, drop]);

  const create = useAction(
    (body: object) => {
      idempotency.current ??= crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
      return api<{ id: number; code: string }>("/api/orders", { method: "POST", json: body, headers: { "Idempotency-Key": idempotency.current } });
    },
    {
      silent: true,
      onSuccess: (r) => {
        toast.success(`${r.code} requested`, { description: "Nearby riders can see it now." });
        // Next keeps this page alive (React <Activity>), so start the next booking from a clean
        // form and, crucially, a new idempotency key: reusing it would replay this order instead.
        idempotency.current = null;
        setPickup(null);
        setDrop(null);
        setSize("S");
        setWeight("1");
        setPriority("NORMAL");
        setRecipientName("");
        setRecipientPhone("");
        setNotes("");
        setErrors({});
        router.push(`/customer/orders/${r.id}`);
      },
    },
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!pickup) errs.pickup = "Choose a pickup address from the list";
    if (!drop) errs.drop = "Choose a drop-off address from the list";
    if (!recipientName.trim()) errs.recipientName = "Who should receive it?";
    else if (recipientName.trim().length < 2) errs.recipientName = "Recipient name is too short";
    if (!/^\+?[0-9\s-]{10,16}$/.test(recipientPhone.trim())) errs.recipientPhone = "Enter a valid phone number";
    const w = Number(weight);
    const max = SIZES.find((s) => s.value === size)!.max;
    if (!w || w <= 0) errs.weight = "Enter the weight";
    else if (w > max) errs.weight = `${SIZES.find((s) => s.value === size)!.title} parcels go up to ${max} kg`;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    create.mutate(
      { pickup, drop, packageSize: size, weightKg: w, priority, recipientName, recipientPhone, notes: notes || undefined },
      {
        onError: (err) => {
          if (err instanceof ApiClientError && err.status === 422) setErrors({ form: err.message });
          else setErrors({ form: errorMessage(err) });
        },
      },
    );
  };

  const swap = () => {
    setPickup(drop);
    setDrop(pickup);
  };

  const fill = () => {
    setRecipientName(me?.name ?? "");
    setRecipientPhone(me?.phone ?? "");
  };

  return (
    <form onSubmit={submit} noValidate className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <PageHeader title="Send a parcel" description="Live fare from real distance. You'll see the rider the moment one accepts." />

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-8">
        <div className="flex flex-col gap-6">
          {/* Route */}
          <section className="panel p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink">Route</h2>
              <Button type="button" size="sm" variant="ghost" onClick={swap} disabled={!pickup && !drop}>
                <ArrowsDownUp size={14} /> Swap
              </Button>
            </div>
            <div className="relative mt-3 grid gap-3">
              <Field label="Pickup" htmlFor="pickup" error={errors.pickup}>
                <PlaceInput id="pickup" kind="pickup" value={pickup} onChange={(p) => { setPickup(p); setErrors((e) => ({ ...e, pickup: "" })); }} placeholder="Search address or place" invalid={!!errors.pickup} />
              </Field>
              <Field label="Drop-off" htmlFor="drop" error={errors.drop}>
                <PlaceInput id="drop" kind="drop" value={drop} onChange={(p) => { setDrop(p); setErrors((e) => ({ ...e, drop: "" })); }} placeholder="Where is it going?" invalid={!!errors.drop} />
              </Field>

            </div>
          </section>

          {/* Package */}
          <section className="panel p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold text-ink">Package</h2>
            <div role="radiogroup" className="mt-4 grid gap-2.5 sm:grid-cols-3">
              {SIZES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  aria-checked={size === s.value}
                  onClick={() => setSize(s.value)}
                  className={cn(
                    "flex items-center gap-3 rounded-[12px] border p-3.5 text-left transition-all sm:flex-col sm:items-start",
                    size === s.value ? "border-ink bg-surface shadow-[0_0_0_1px_var(--ink)]" : "border-line hover:border-line-strong",
                  )}
                >
                  <s.icon size={22} className={size === s.value ? "text-ink" : "text-faint"} />
                  <span>
                    <span className="block text-sm font-medium text-ink">{s.title}</span>
                    <span className="block text-xs text-muted">{s.body}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
              <Field label="Weight (kg)" htmlFor="weight" error={errors.weight}>
                <Input id="weight" inputMode="decimal" type="number" min={0.1} step={0.1} value={weight} onChange={(e) => setWeight(e.target.value)} aria-invalid={!!errors.weight} />
              </Field>
              <Field label="Note for rider" htmlFor="notes" hint="Optional. Gate number, fragile items, timing.">
                <Input id="notes" value={notes} maxLength={400} onChange={(e) => setNotes(e.target.value)} placeholder="Fragile, call on arrival" />
              </Field>
            </div>
          </section>

          {/* Recipient */}
          <section className="panel p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink">Recipient</h2>
              <button type="button" onClick={fill} className="text-[13px] font-medium text-muted underline decoration-line-strong underline-offset-4 hover:text-ink">
                It&apos;s me
              </button>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="rname" error={errors.recipientName}>
                <Input id="rname" autoComplete="off" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} aria-invalid={!!errors.recipientName} />
              </Field>
              <Field label="Phone" htmlFor="rphone" error={errors.recipientPhone}>
                <Input id="rphone" type="tel" placeholder="+92 3xx xxxxxxx" value={recipientPhone} onChange={(e) => setRecipientPhone(e.target.value)} aria-invalid={!!errors.recipientPhone} />
              </Field>
            </div>
            <p className="mt-3 text-xs text-muted">They&apos;ll get a 4-digit code to give the rider. A delivery can&apos;t be completed without it.</p>
          </section>

          {/* Priority */}
          <section className="panel p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-ink">Delivery priority</h2>
              {quote && quote.surge > 1 && (
                <Tooltip content={`${quote.demand.pending} open requests for ${quote.demand.onlineRiders} online riders. Fares rise slightly until supply catches up.`}>
                  <span className="inline-flex items-center gap-1 rounded-full bg-high-soft px-2 py-0.5 text-xs font-medium text-high">
                    <TrendUp size={13} weight="bold" /> Peak hours ×{quote.surge.toFixed(2)}
                  </span>
                </Tooltip>
              )}
            </div>
            <div role="radiogroup" className="mt-4 grid gap-2.5 sm:grid-cols-3">
              {SPEEDS.map((s) => {
                const on = priority === s.value;
                const tone = s.value === "URGENT" ? "var(--urgent)" : s.value === "HIGH" ? "var(--high)" : "var(--ink)";
                return (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPriority(s.value)}
                    style={on ? { borderColor: tone, boxShadow: `0 0 0 1px ${tone}` } : undefined}
                    className={cn("flex flex-col gap-2 rounded-[12px] border p-3.5 text-left transition-all", !on && "border-line hover:border-line-strong")}
                  >
                    <span className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium" style={{ color: s.value === "NORMAL" ? undefined : tone }}>
                        {s.icon && <s.icon size={14} weight="bold" />}
                        {s.title}
                      </span>
                      <span className="font-mono text-[13px] text-ink tnum">{quote ? pkr(quote.options[s.value]) : "–"}</span>
                    </span>
                    <span className="text-xs text-muted">{s.body}</span>
                    <span className="inline-flex items-center gap-1 text-[11.5px] text-faint">
                      <Clock size={12} /> Pickup target {PICKUP_SLA_MIN[s.value]} min
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Summary */}
        <aside className="lg:sticky lg:top-6 lg:self-start">
          <div className="panel overflow-hidden">
            <LiveMap
              markers={markers}
              routes={route?.path ? [{ id: "r", path: route.path }] : []}
              className="h-56 sm:h-64"
              padding={{ top: 56, right: 40, bottom: 30, left: 40 }}
            />
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3">
                <Metric icon={<Path size={14} />} label="Road distance" value={route ? formatKm(route.distanceKm) : quote ? formatKm(quote.distanceKm) : "–"} />
                <Metric icon={<Clock size={14} />} label="Drive time" value={route ? `${route.durationMin} min` : quote ? `~${quote.etaMin} min` : "–"} />
              </div>
              <div className="flex items-end justify-between border-t border-line pt-4">
                <div>
                  <p className="text-xs text-muted">Total fare</p>
                  <p className="mt-0.5 font-mono text-[28px] leading-none font-medium tracking-tight text-ink tnum">
                    {quote ? pkr(quote.fare) : ready && quoting ? <span className="skeleton inline-block h-7 w-28 align-middle" /> : "Rs –"}
                  </p>
                </div>
                <p className="max-w-[44%] text-right text-[11.5px] leading-snug text-faint">Cash or wallet on delivery. No charge if you cancel before pickup.</p>
              </div>
              {quoteError && <p className="text-xs text-urgent">{errorMessage(quoteError)}</p>}
              {errors.form && (
                <p role="alert" className="rounded-[10px] border border-urgent-line bg-urgent-soft px-3 py-2 text-[13px] text-urgent">
                  {errors.form}
                </p>
              )}
              <Button type="submit" variant="primary" size="lg" className="w-full" loading={create.isPending}>
                Request pickup{quote ? ` · ${pkr(quote.fare)}` : ""}
              </Button>
            </div>
          </div>
        </aside>
      </div>
    </form>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-[10px] bg-surface-2 px-3 py-2.5">
      <p className="inline-flex items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 font-mono text-[15px] font-medium text-ink tnum">{value}</p>
    </div>
  );
}

"use client";

import { Motorcycle, Package } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { ApiClientError, api, errorMessage } from "@/lib/client/api";
import { useStartSession } from "@/lib/client/session";
import { AuthFrame } from "./auth-frame";

type Role = "customer" | "rider";

export function SignUp() {
  const startSession = useStartSession();
  const [role, setRole] = useState<Role>("customer");
  // "Ride with LogiPulse" links here with ?role=rider. Read it after mount so the static page and the
  // first client render match, and the form is never swapped out under someone who's already typing.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time preset from the URL
    if (new URLSearchParams(window.location.search).get("role") === "rider") setRole("rider");
  }, []);
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", vehicle: "bike", plate: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // Pages stay alive across navigations (React <Activity>): start clean when this one is shown again.
  useLayoutEffect(
    () => () => {
      setBusy(false);
      setErrors({});
      setForm((f) => ({ ...f, password: "" }));
    },
    [],
  );
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const res = await api<{ redirect: string }>("/api/auth/signup", {
        method: "POST",
        json: { ...form, role, vehicle: role === "rider" ? form.vehicle : undefined, plate: role === "rider" ? form.plate : undefined },
      });
      startSession(res.redirect);
    } catch (err) {
      if (err instanceof ApiClientError && Array.isArray(err.details)) {
        const map: Record<string, string> = {};
        for (const i of err.details as { path: string[]; message: string }[]) map[i.path[0]] ??= i.message;
        setErrors(map);
      } else if (err instanceof ApiClientError && err.status === 409) setErrors({ email: err.message });
      else setErrors({ form: errorMessage(err) });
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <h2 className="text-2xl font-semibold tracking-tight text-ink">Create your account</h2>
      <p className="mt-1.5 text-sm text-muted">Send parcels as a customer, or join the fleet as a rider.</p>

      <Segmented
        className="mt-6 w-full"
        value={role}
        onChange={setRole}
        options={[
          { value: "customer", label: <><Package size={15} /> Customer</> },
          { value: "rider", label: <><Motorcycle size={15} /> Rider</> },
        ]}
      />

      <form onSubmit={submit} className="mt-6 grid gap-4" noValidate>
        <Field label="Full name" htmlFor="name" error={errors.name}>
          <Input id="name" autoComplete="name" value={form.name} onChange={set("name")} aria-invalid={!!errors.name} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" htmlFor="email" error={errors.email}>
            <Input id="email" type="email" autoComplete="email" value={form.email} onChange={set("email")} aria-invalid={!!errors.email} />
          </Field>
          <Field label="Phone" htmlFor="phone" error={errors.phone}>
            <Input id="phone" type="tel" autoComplete="tel" placeholder="+92 3xx xxxxxxx" value={form.phone} onChange={set("phone")} aria-invalid={!!errors.phone} />
          </Field>
        </div>
        {role === "rider" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Vehicle">
              <Segmented
                className="w-full"
                value={form.vehicle as "bike" | "car" | "van"}
                onChange={(v) => setForm((f) => ({ ...f, vehicle: v }))}
                options={[
                  { value: "bike", label: "Bike" },
                  { value: "car", label: "Car" },
                  { value: "van", label: "Van" },
                ]}
              />
            </Field>
            <Field label="Plate number" htmlFor="plate" error={errors.plate}>
              <Input id="plate" placeholder="KHI-1234" value={form.plate} onChange={set("plate")} />
            </Field>
          </div>
        )}
        <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters.">
          <Input id="password" type="password" autoComplete="new-password" value={form.password} onChange={set("password")} aria-invalid={!!errors.password} />
        </Field>
        {errors.form && (
          <p role="alert" className="rounded-[10px] border border-urgent-line bg-urgent-soft px-3 py-2 text-[13px] text-urgent">
            {errors.form}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" loading={busy}>
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
          Sign in
        </Link>
      </p>
    </AuthFrame>
  );
}
